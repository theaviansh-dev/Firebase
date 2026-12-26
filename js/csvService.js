import { createTask, toggleTaskCompletion, formatDueDateInput } from "./tasksService.js";

export const exportTasksToCSV = (tasks) => {
    if (!window.XLSX) {
        throw new Error("CSV library is still loading");
    }
    if (!tasks || tasks.length === 0) {
        return 0;
    }
    const rows = tasks.map((t) => ({
        Title: t.title || "",
        Description: t.description || "",
        Completed: Boolean(t.completed),
        Priority: t.priority || "medium",
        Category: t.category || "Personal",
        DueDate: formatDueDateInput(t.dueDate)
    }));
    const ws = window.XLSX.utils.json_to_sheet(rows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Tasks");
    window.XLSX.writeFile(wb, "tasks-export.csv", { bookType: "csv" });
    return rows.length;
};

const normalizeDueDate = (val) => {
    if (val === null || val === undefined || val === "") return "";
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
        return formatDueDateInput(val);
    }
    if (typeof val === "number" && window.XLSX?.SSF?.parse_date_code) {
        const parsed = window.XLSX.SSF.parse_date_code(val);
        if (parsed && parsed.y && parsed.m && parsed.d) {
            return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
        }
    }
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) {
        return formatDueDateInput(d);
    }
    return "";
};

export const importTasksFromCSV = async (db, uid, file) => {
    if (!window.XLSX) {
        throw new Error("CSV library is still loading");
    }
    const buffer = await file.arrayBuffer();
    const wb = window.XLSX.read(buffer, { type: "array" });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
    let imported = 0;

    for (const row of rows) {
        const title = String(row.Title || row.title || "").trim();
        if (!title) continue;
        const priorityRaw = String(row.Priority || row.priority || "medium").toLowerCase().trim();
        const priority = ["low", "medium", "high"].includes(priorityRaw) ? priorityRaw : "medium";
        const category = String(row.Category || row.category || "Personal").trim() || "Personal";
        const description = String(row.Description || row.description || "").trim();
        const dueDate = normalizeDueDate(row.DueDate ?? row.dueDate ?? row["Due Date"] ?? "");
        const completedRaw = String(row.Completed ?? row.completed ?? "").toLowerCase().trim();
        const completed = completedRaw === "true" || completedRaw === "1" || completedRaw === "yes";

        const docRef = await createTask(db, uid, {
            title: title.slice(0, 200),
            description: description.slice(0, 2000),
            priority,
            category: category.slice(0, 50),
            dueDate
        });
        if (completed && docRef?.id) {
            await toggleTaskCompletion(db, uid, docRef.id, true);
        }
        imported++;
    }

    return imported;
};
