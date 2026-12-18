const API_URL = "http://127.0.0.1:8000";

let token = null;
let page = 1;
let pages = 0;
let busy = false;

const $ = id => document.getElementById(id);


// Send requests to Backend

async function api(path, method = "GET", body = null) {

    const headers = {};

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const options = { method, headers };

    if (body instanceof URLSearchParams) {
        options.body = body;
    } else if (body !== null) {
        headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;

    try {
        response = await fetch(API_URL + path, options);
    } catch {
        throw new Error("Cannot connect to the API.");
    }

    const result = await response.json().catch(() => null);

    if (!response.ok) {

        if (response.status === 401 && token) {
            logout();
        }

        const detail = result?.detail;

        const message = Array.isArray(detail)
            ? detail.map(item => item.msg).join(", ")
            : detail;

        throw new Error(message || `Error ${response.status}`);
    }

    return result;
}


// Loading and error states

function showError(message) {
    $("error-message").textContent = message;
    $("error-message").hidden = false;
}

function setBusy(value) {

    busy = value;

    document.querySelectorAll("button").forEach(button => {
        button.disabled = value;
    });

    if (!value) {
        $("prev-page").disabled = page <= 1;
        $("next-page").disabled = page >= pages;
    }

    $("dashboard").setAttribute("aria-busy", String(value));
}

async function run(action, message = "") {

    if (busy) return;

    $("error-message").hidden = true;
    $("status").textContent = "Loading...";

    setBusy(true);

    try {
        await action();
        $("status").textContent = message;

    } catch (error) {
        $("status").textContent = "";
        showError(error.message);

    } finally {
        setBusy(false);
    }
}


// Register

$("register-form").addEventListener("submit", event => {

    event.preventDefault();

    run(async () => {

        const username = $("register-username").value.trim();
        const password = $("register-password").value;

        await api("/register", "POST", {
            username,
            password
        });

        $("register-form").reset();
        $("login-username").value = username;

    }, "Registration successful. Please log in.");
});


// Login

$("login-form").addEventListener("submit", event => {

    event.preventDefault();

    run(async () => {

        const formData = new URLSearchParams();

        formData.append(
            "username",
            $("login-username").value.trim()
        );

        formData.append(
            "password",
            $("login-password").value
        );

        const result = await api("/login", "POST", formData);

        token = result.access_token;

        let user;

        try {
            user = await api("/me");
        } catch (error) {
            logout();
            throw error;
        }

        $("login-form").reset();
        $("auth-section").hidden = true;
        $("dashboard").hidden = false;
        $("logout-btn").hidden = false;

        $("welcome-user").textContent =
            `Welcome, ${user.username}!`;

        page = 1;

        await loadTasks();

    }, "Login successful.");
});


// Logout

function logout() {

    token = null;
    page = 1;
    pages = 0;

    $("auth-section").hidden = false;
    $("dashboard").hidden = true;
    $("logout-btn").hidden = true;

    $("welcome-user").textContent = "";
    $("task-list").replaceChildren();
    $("page-info").textContent = "";
}

$("logout-btn").addEventListener("click", () => {
    logout();
    $("error-message").hidden = true;
    $("status").textContent = "Logged out.";
});


// Load tasks

async function loadTasks(requestedPage = page) {

    let data = await api(
        `/tasks?page=${requestedPage}&limit=5`
    );

    const validPage = Math.max(
        1,
        Math.min(requestedPage, data.pages || 1)
    );

    if (validPage !== requestedPage) {
        data = await api(
            `/tasks?page=${validPage}&limit=5`
        );
    }

    page = validPage;
    pages = data.pages;

    renderTasks(data.items);

    $("page-info").textContent = pages
        ? `Page ${page} of ${pages} - ${data.total} tasks`
        : "No tasks";

}


// Create buttons dynamically

function createButton(label, handler, className = "") {

    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;
    button.className = className;

    button.addEventListener("click", handler);

    return button;
}


// Display tasks

function renderTasks(tasks) {

    const list = $("task-list");

    list.replaceChildren();

    for (const task of tasks) {

        const item = document.createElement("li");
        item.className = "task-item";

        const title = document.createElement("span");
        title.textContent = task.title;

        if (task.done) {
            title.classList.add("completed");
        }

        const actions = document.createElement("div");
        actions.className = "task-actions";

        const toggleButton = createButton(
            task.done ? "Undo" : "Done",
            () => run(async () => {
                await api(`/tasks/${task.id}`, "PUT", {
                    title: task.title,
                    done: !task.done
                });

                await loadTasks();
            })
        );

        const editButton = createButton("Edit", () => {

            const newTitle = prompt("Edit task:", task.title);

            if (newTitle === null) return;

            if (!newTitle.trim() || newTitle.trim().length > 100) {
                showError("Enter a title between 1 and 100 characters.");
                return;
            }

            run(async () => {

                await api(`/tasks/${task.id}`, "PUT", {
                    title: newTitle.trim(),
                    done: task.done
                });

                await loadTasks();

            }, "Task updated.");
        });

        const deleteButton = createButton("Delete", () => {

            if (!confirm("Delete this task and its attachments?")) {
                return;
            }

            run(async () => {

                await api(`/tasks/${task.id}`, "DELETE");

                await loadTasks();

            }, "Task deleted.");

        }, "delete-btn");

        actions.append(
            toggleButton,
            editButton,
            deleteButton
        );

        item.append(title, actions);
        list.append(item);
    }
}


// Create task

$("task-form").addEventListener("submit", event => {

    event.preventDefault();

    run(async () => {

        const title = $("task-title").value.trim();

        if (!title) {
            throw new Error("Please enter a task.");
        }

        await api("/tasks", "POST", {
            title,
            done: false
        });

        $("task-form").reset();

        await loadTasks(1);

    }, "Task created.");
});


// Pagination

$("prev-page").addEventListener("click", () => {

    if (page > 1) {
        run(() => loadTasks(page - 1));
    }

});

$("next-page").addEventListener("click", () => {

    if (page < pages) {
        run(() => loadTasks(page + 1));
    }

});