export const boot = async () => {
    const [
        { default: Alpine },
        { default: persist },
        { initializeApp },
        {
            getAuth,
            RecaptchaVerifier,
            GoogleAuthProvider,
            signInWithPopup,
            createUserWithEmailAndPassword,
            signInWithEmailAndPassword,
            signOut,
            onAuthStateChanged
        },
        {
            initializeFirestore,
            persistentLocalCache,
            persistentMultipleTabManager
        },
        { bridge },
        { default: initRecaptcha },
        {
            subscribeToTasks,
            createTask,
            updateTask,
            toggleTaskCompletion,
            deleteTask,
            formatDueDateInput
        },
        {
            exportTasksToCSV,
            importTasksFromCSV
        }
    ] = await Promise.all([
        import("https://cdn.jsdelivr.net/npm/alpinejs@3.15.0/dist/module.esm.js"),
        import("https://cdn.jsdelivr.net/npm/@alpinejs/persist@3.15.0/dist/module.esm.js"),
        import("https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js"),
        import("./bridge.js"),
        import("./initRecaptcha.js"),
        import("./tasksService.js"),
        import("./csvService.js")
    ]);

    Alpine.plugin(persist);

    const firebaseConfig = JSON.parse(atob(bridge));
    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = initializeFirestore(app, {
        localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager()
        })
    });
    const googleProvider = new GoogleAuthProvider();

    const PAGE_TITLES = {
        verification: "Human Verification — Tasks",
        auth: "Sign In — Tasks",
        dashboard: "Tasks — Workspace"
    };

    const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };

    document.addEventListener("alpine:init", () => {
        Alpine.data("boot", () => ({
            // Navigation & Verification
            currentView: Alpine.$persist("verification").as("currentView"),
            captchaRequest: Alpine.$persist(Date.now()).as("captchaRequest"),
            captchaVerified: Alpine.$persist(false).as("captchaVerified"),
            status: "",
            recaptchaVerifier: null,
            recaptchaWidgetId: null,

            // Auth
            isSignUp: false,
            loading: true,
            email: "",
            password: "",
            errorMessage: "",
            user: null,
            unsubscribeAuth: null,

            // Firestore Tasks
            tasks: [],
            tasksLoading: true,
            tasksError: "",
            fromCache: false,
            unsubscribeTasks: null,
            isOnline: navigator.onLine,

            // Filters, Search, Sort
            activeFilter: "all",
            activeCategory: "All",
            searchQuery: "",
            sortBy: "newest",
            categories: ["Personal", "Work", "Study", "Shopping", "Health", "Other"],

            // UI State & Modals
            sidebarOpen: false,
            taskModalOpen: false,
            editingTaskId: null,
            taskForm: {
                title: "",
                description: "",
                priority: "medium",
                category: "Personal",
                dueDate: ""
            },
            formError: "",
            submittingTask: false,

            deleteModalOpen: false,
            taskToDelete: null,

            detailModalOpen: false,
            selectedTask: null,

            settingsModalOpen: false,
            reducedMotion: Alpine.$persist(false).as("reducedMotion"),
            isDraggingCSV: false,

            toasts: [],

            async init() {
                if (this.captchaVerified && Date.now() - this.captchaRequest >= 864e5) {
                    this.captchaVerified = false;
                    this.currentView = "verification";
                }

                this.$watch("currentView", (val) => {
                    document.title = PAGE_TITLES[val] || "Tasks";
                });
                document.title = PAGE_TITLES[this.currentView] || "Tasks";

                window.addEventListener("online", () => {
                    this.isOnline = true;
                    this.addToast("Back online — syncing changes", "info");
                });
                window.addEventListener("offline", () => {
                    this.isOnline = false;
                    this.addToast("You are offline — changes will sync when reconnected", "info");
                });

                this.unsubscribeAuth = onAuthStateChanged(auth, (user) => {
                    this.user = user;
                    this.loading = false;

                    if (this.unsubscribeTasks) {
                        this.unsubscribeTasks();
                        this.unsubscribeTasks = null;
                    }

                    if (user) {
                        this.clearForm();
                        this.currentView = "dashboard";
                        this.startTasksListener(user.uid);
                    } else {
                        this.tasks = [];
                        this.tasksLoading = false;
                        if (this.currentView === "dashboard") {
                            this.taskModalOpen = false;
                            this.deleteModalOpen = false;
                            this.detailModalOpen = false;
                            this.settingsModalOpen = false;
                            this.currentView = "auth";
                        }
                    }
                });

                this.$nextTick(async () => {
                    if (this.currentView === "verification") {
                        await initRecaptcha(this, auth, RecaptchaVerifier);
                    }
                });

                setTimeout(() => console.clear(), 2000);
            },

            startTasksListener(uid) {
                this.tasksLoading = true;
                this.tasksError = "";
                this.unsubscribeTasks = subscribeToTasks(
                    db,
                    uid,
                    (tasks, fromCache) => {
                        this.tasks = tasks;
                        this.fromCache = fromCache;
                        this.tasksLoading = false;
                        if (window.lucide) {
                            this.$nextTick(() => window.lucide.createIcons());
                        }
                    },
                    (error) => {
                        console.error("Firestore listener error:", error);
                        this.tasksError = "Unable to sync tasks. Check your connection or permissions.";
                        this.tasksLoading = false;
                    }
                );
            },

            // Computed Stats
            get stats() {
                const total = this.tasks.length;
                const completed = this.tasks.filter((t) => t.completed).length;
                const pending = total - completed;
                const overdue = this.tasks.filter((t) => !t.completed && this.isOverdue(t)).length;
                const today = this.tasks.filter((t) => t.dueDate && this.isToday(t.dueDate)).length;
                const endOfToday = new Date();
                endOfToday.setHours(23, 59, 59, 999);
                const upcoming = this.tasks.filter((t) => {
                    if (!t.dueDate || t.completed) return false;
                    const d = t.dueDate.toDate ? t.dueDate.toDate() : new Date(t.dueDate);
                    return d > endOfToday;
                }).length;
                const high = this.tasks.filter((t) => t.priority === "high" && !t.completed).length;
                const completionRate = total === 0 ? 0 : Math.round((completed / total) * 100);
                return { total, completed, pending, overdue, today, upcoming, high, completionRate };
            },

            get greeting() {
                const hour = new Date().getHours();
                const name = this.user?.displayName || this.user?.email?.split("@")[0] || "User";
                if (hour < 12) return `Good morning, ${name}`;
                if (hour < 18) return `Good afternoon, ${name}`;
                return `Good evening, ${name}`;
            },

            get formattedToday() {
                return new Date().toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric"
                });
            },

            get filteredTasks() {
                let list = [...this.tasks];

                // Filter by view
                if (this.activeFilter === "today") {
                    list = list.filter((t) => t.dueDate && this.isToday(t.dueDate));
                } else if (this.activeFilter === "upcoming") {
                    const endOfToday = new Date();
                    endOfToday.setHours(23, 59, 59, 999);
                    list = list.filter((t) => {
                        if (!t.dueDate || t.completed) return false;
                        const d = t.dueDate.toDate ? t.dueDate.toDate() : new Date(t.dueDate);
                        return d > endOfToday;
                    });
                } else if (this.activeFilter === "completed") {
                    list = list.filter((t) => t.completed);
                } else if (this.activeFilter === "pending") {
                    list = list.filter((t) => !t.completed);
                } else if (this.activeFilter === "overdue") {
                    list = list.filter((t) => !t.completed && this.isOverdue(t));
                } else if (this.activeFilter === "high") {
                    list = list.filter((t) => t.priority === "high" && !t.completed);
                }

                // Filter by category
                if (this.activeCategory !== "All") {
                    list = list.filter((t) => t.category === this.activeCategory);
                }

                // Search
                const q = this.searchQuery.trim().toLowerCase();
                if (q) {
                    list = list.filter(
                        (t) =>
                            (t.title && t.title.toLowerCase().includes(q)) ||
                            (t.description && t.description.toLowerCase().includes(q))
                    );
                }

                // Sort
                const getMs = (ts) => {
                    if (!ts) return null;
                    if (typeof ts.toMillis === "function") return ts.toMillis();
                    if (typeof ts.seconds === "number") return ts.seconds * 1000;
                    return null;
                };

                list.sort((a, b) => {
                    if (this.sortBy === "oldest") {
                        return (getMs(a.createdAt) ?? Date.now()) - (getMs(b.createdAt) ?? Date.now());
                    }
                    if (this.sortBy === "priority") {
                        return (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
                    }
                    if (this.sortBy === "dueDate") {
                        const da = getMs(a.dueDate) ?? Number.MAX_SAFE_INTEGER;
                        const dbVal = getMs(b.dueDate) ?? Number.MAX_SAFE_INTEGER;
                        return da - dbVal;
                    }
                    return (getMs(b.createdAt) ?? Date.now()) - (getMs(a.createdAt) ?? Date.now());
                });

                return list;
            },

            // Date Helpers
            isToday(ts) {
                if (!ts) return false;
                const d = ts.toDate ? ts.toDate() : new Date(ts);
                const now = new Date();
                return (
                    d.getFullYear() === now.getFullYear() &&
                    d.getMonth() === now.getMonth() &&
                    d.getDate() === now.getDate()
                );
            },

            isOverdue(task) {
                if (!task.dueDate || task.completed) return false;
                const d = task.dueDate.toDate ? task.dueDate.toDate() : new Date(task.dueDate);
                const startOfToday = new Date();
                startOfToday.setHours(0, 0, 0, 0);
                return d < startOfToday;
            },

            formatDueDate(ts) {
                if (!ts) return "";
                const d = ts.toDate ? ts.toDate() : new Date(ts);
                if (this.isToday(ts)) return "Today";
                return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
            },

            // Task CRUD
            openNewTaskModal() {
                this.editingTaskId = null;
                this.taskForm = {
                    title: "",
                    description: "",
                    priority: "medium",
                    category: this.activeCategory !== "All" ? this.activeCategory : "Personal",
                    dueDate: formatDueDateInput(new Date())
                };
                this.formError = "";
                this.taskModalOpen = true;
            },

            openEditTaskModal(task) {
                this.editingTaskId = task.id;
                this.taskForm = {
                    title: task.title || "",
                    description: task.description || "",
                    priority: task.priority || "medium",
                    category: task.category || "Personal",
                    dueDate: formatDueDateInput(task.dueDate)
                };
                this.formError = "";
                this.detailModalOpen = false;
                this.taskModalOpen = true;
            },

            async saveTask() {
                if (this.submittingTask || !this.user) return;
                const title = this.taskForm.title.trim();
                if (!title) {
                    this.formError = "Task title is required.";
                    return;
                }
                if (title.length > 200) {
                    this.formError = "Title must be 200 characters or fewer.";
                    return;
                }

                this.submittingTask = true;
                this.formError = "";

                try {
                    if (this.editingTaskId) {
                        await updateTask(db, this.user.uid, this.editingTaskId, this.taskForm);
                        this.addToast("Task updated", "success");
                    } else {
                        await createTask(db, this.user.uid, this.taskForm);
                        this.addToast("Task created", "success");
                    }
                    this.taskModalOpen = false;
                } catch (err) {
                    console.error("Save task error:", err);
                    this.formError = "Failed to save task. Please try again.";
                } finally {
                    this.submittingTask = false;
                }
            },

            async toggleComplete(task) {
                if (!this.user) return;
                try {
                    await toggleTaskCompletion(db, this.user.uid, task.id, !task.completed);
                    this.addToast(!task.completed ? "Task completed" : "Task reopened", "success");
                } catch (err) {
                    console.error("Toggle error:", err);
                    this.addToast("Could not update task", "error");
                }
            },

            confirmDelete(task) {
                this.taskToDelete = task;
                this.detailModalOpen = false;
                this.deleteModalOpen = true;
            },

            async executeDelete() {
                if (!this.user || !this.taskToDelete) return;
                const id = this.taskToDelete.id;
                this.deleteModalOpen = false;
                this.taskToDelete = null;
                try {
                    await deleteTask(db, this.user.uid, id);
                    this.addToast("Task deleted", "success");
                } catch (err) {
                    console.error("Delete error:", err);
                    this.addToast("Failed to delete task", "error");
                }
            },

            openTaskDetail(task) {
                this.selectedTask = task;
                this.detailModalOpen = true;
            },

            // CSV Export & Import (SheetJS)
            exportCSV() {
                try {
                    const count = exportTasksToCSV(this.tasks);
                    if (count === 0) {
                        this.addToast("No tasks to export", "info");
                    } else {
                        this.addToast(`Exported ${count} tasks to CSV`, "success");
                    }
                } catch (err) {
                    this.addToast(err.message || "Failed to export CSV", "error");
                }
            },

            async importCSV(event) {
                const file = event.target.files?.[0];
                if (!file || !this.user) return;
                try {
                    const imported = await importTasksFromCSV(db, this.user.uid, file);
                    this.addToast(
                        imported > 0 ? `Imported ${imported} tasks` : "No valid tasks found in CSV",
                        imported > 0 ? "success" : "info"
                    );
                } catch (err) {
                    console.error("CSV import error:", err);
                    this.addToast(err.message || "Failed to import CSV file", "error");
                } finally {
                    event.target.value = "";
                }
            },

            async handleDropCSV(event) {
                this.isDraggingCSV = false;
                const file = event.dataTransfer?.files?.[0];
                if (!file || !this.user) return;
                try {
                    const imported = await importTasksFromCSV(db, this.user.uid, file);
                    this.addToast(
                        imported > 0 ? `Imported ${imported} tasks` : "No valid tasks found in CSV",
                        imported > 0 ? "success" : "info"
                    );
                } catch (err) {
                    console.error("CSV drop import error:", err);
                    this.addToast(err.message || "Failed to import CSV file", "error");
                }
            },

            // Toast Notifications
            addToast(message, type = "info") {
                const id = Date.now() + Math.random();
                this.toasts.push({ id, message, type });
                setTimeout(() => {
                    this.toasts = this.toasts.filter((t) => t.id !== id);
                }, 3200);
            },

            // Auth Methods
            async popupsignin() {
                this.loading = true;
                this.errorMessage = "";
                try {
                    await signInWithPopup(auth, googleProvider);
                } catch (err) {
                    this.errorMessage = this.formatError(err.code);
                } finally {
                    this.loading = false;
                }
            },

            async handleSubmit() {
                this.loading = true;
                this.errorMessage = "";
                try {
                    if (this.isSignUp) {
                        await createUserWithEmailAndPassword(auth, this.email, this.password);
                    } else {
                        await signInWithEmailAndPassword(auth, this.email, this.password);
                    }
                } catch (err) {
                    this.errorMessage = this.formatError(err.code);
                } finally {
                    this.loading = false;
                }
            },

            async logout() {
                this.loading = true;
                this.settingsModalOpen = false;
                try {
                    if (this.unsubscribeTasks) {
                        this.unsubscribeTasks();
                        this.unsubscribeTasks = null;
                    }
                    await signOut(auth);
                    this.user = null;
                    this.tasks = [];
                    this.currentView = "auth";
                } catch (err) {
                    this.errorMessage = "Error signing out.";
                } finally {
                    this.loading = false;
                    setTimeout(() => console.clear(), 500);
                }
            },

            clearForm() {
                this.email = "";
                this.password = "";
                this.errorMessage = "";
            },

            test() {
                if (this.email && this.password) {
                    this.clearForm();
                } else {
                    this.email = "example@go.com";
                    this.password = "123allsmall";
                }
            },

            formatError(code) {
                switch (code) {
                    case "auth/invalid-credential":
                        return "Invalid email or password match.";
                    case "auth/email-already-in-use":
                        return "This email profile is already taken.";
                    case "auth/weak-password":
                        return "Password should be at least 6 characters.";
                    case "auth/invalid-email":
                        return "Please enter a valid email structure.";
                    case "auth/popup-closed-by-user":
                        return;
                    default:
                        return (code || "unknown-error").replace("auth/", "").replace(/-/g, " ");
                }
            },

            destroy() {
                if (this.unsubscribeAuth) {
                    this.unsubscribeAuth();
                    this.unsubscribeAuth = null;
                }
                if (this.unsubscribeTasks) {
                    this.unsubscribeTasks();
                    this.unsubscribeTasks = null;
                }
                if (this.recaptchaVerifier) {
                    this.recaptchaVerifier.clear();
                    this.recaptchaVerifier = null;
                }
            }
        }));
    });

    window.Alpine = Alpine;
    Alpine.start();
};
