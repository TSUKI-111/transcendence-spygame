let checking = false;

async function checkEndpoint(url) {
    try {
        const response = await fetch(url, {
            cache: "no-store",
            signal: AbortSignal.timeout(15000)
        });

        const data = await response.json().catch(() => null);

        return {
            code: response.status,
            data: data
        };
    } catch {
        return {
            code: null,
            data: null
        };
    }
}

function setStatus(id, text, className) {
    const element = document.getElementById(id);

    element.textContent = text;
    element.className = className;
}

async function refreshStatus() {
    if (checking)
        return;

    checking = true;

    const button = document.getElementById("refresh");
    button.disabled = true;

    try {
        const [health, ready] = await Promise.all([
            checkEndpoint("/api/health"),
            checkEndpoint("/api/ready")
        ]);

        const backendUp =
            health.code === 200 &&
            health.data?.status === "ok";

        const databaseUp =
            ready.code === 200 &&
            ready.data?.status === "ready" &&
            ready.data?.database === "connected";

        const databaseDown =
            ready.code === 503 &&
            ready.data?.status === "unavailable" &&
            ready.data?.database === "unavailable";

        const gatewayError =
            health.code === 502 || health.code === 504;

        if (backendUp) {
            setStatus("backend-status", "Operational", "healthy");
        } else if (gatewayError) {
            setStatus("backend-status", "Unavailable", "unhealthy");
        } else {
            setStatus("backend-status", "Unknown", "unknown");
        }

        if (databaseUp) {
            setStatus("database-status", "Connected", "healthy");
        } else if (databaseDown) {
            setStatus("database-status", "Unavailable", "unhealthy");
        } else {
            setStatus("database-status", "Unknown", "unknown");
        }

        if (backendUp && databaseUp) {
            setStatus("overall-status",
                "Services operational", "healthy");
        } else if (backendUp || databaseUp || databaseDown) {
            setStatus("overall-status",
                "Degraded service", "degraded");
        } else if (gatewayError) {
            setStatus("overall-status",
                "API unavailable", "unhealthy");
        } else {
            setStatus("overall-status",
                "Unable to verify status", "unknown");
        }

        document.getElementById("last-checked").textContent =
            new Date().toLocaleTimeString();

    } finally {
        checking = false;
        button.disabled = false;
    }
}

document.getElementById("refresh")
    .addEventListener("click", refreshStatus);

refreshStatus();

setInterval(refreshStatus, 10000);