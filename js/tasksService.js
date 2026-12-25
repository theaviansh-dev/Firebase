import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp,
    Timestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const tasksCollectionRef = (db, uid) => collection(db, "users", uid, "tasks");

export const toTimestamp = (dateStr) => {
    if (!dateStr) return null;
    const date = new Date(dateStr + "T23:59:59");
    return Number.isNaN(date.getTime()) ? null : Timestamp.fromDate(date);
};

export const formatDueDateInput = (ts) => {
    if (!ts) return "";
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    if (Number.isNaN(d.getTime())) return "";
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

export const subscribeToTasks = (db, uid, onData, onError) => {
    const q = query(tasksCollectionRef(db, uid), orderBy("createdAt", "desc"));
    return onSnapshot(
        q,
        (snapshot) => {
            const tasks = snapshot.docs.map((docSnap) => ({
                id: docSnap.id,
                ...docSnap.data()
            }));
            onData(tasks, snapshot.metadata.fromCache);
        },
        (error) => {
            if (onError) onError(error);
        }
    );
};

export const createTask = async (db, uid, taskInput) => {
    const payload = {
        title: (taskInput.title || "").trim(),
        description: (taskInput.description || "").trim(),
        completed: false,
        priority: ["low", "medium", "high"].includes(taskInput.priority) ? taskInput.priority : "medium",
        category: (taskInput.category || "Personal").trim() || "Personal",
        dueDate: toTimestamp(taskInput.dueDate),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    };
    return addDoc(tasksCollectionRef(db, uid), payload);
};

export const updateTask = async (db, uid, taskId, taskInput) => {
    const ref = doc(db, "users", uid, "tasks", taskId);
    const payload = {
        title: (taskInput.title || "").trim(),
        description: (taskInput.description || "").trim(),
        priority: ["low", "medium", "high"].includes(taskInput.priority) ? taskInput.priority : "medium",
        category: (taskInput.category || "Personal").trim() || "Personal",
        dueDate: toTimestamp(taskInput.dueDate),
        updatedAt: serverTimestamp()
    };
    return updateDoc(ref, payload);
};

export const toggleTaskCompletion = async (db, uid, taskId, completed) => {
    const ref = doc(db, "users", uid, "tasks", taskId);
    return updateDoc(ref, {
        completed: Boolean(completed),
        updatedAt: serverTimestamp()
    });
};

export const deleteTask = async (db, uid, taskId) => {
    const ref = doc(db, "users", uid, "tasks", taskId);
    return deleteDoc(ref);
};
