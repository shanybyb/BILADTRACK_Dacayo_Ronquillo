
"use strict";
/* =====================================================
   BILADTRACK - ADVANCED SOLAR DRYING MONITOR
   Weather API: OpenWeatherMap
   Map: Leaflet + OpenStreetMap
   Primary Location Search: Photon.
   Backup Location Search: Nominatim.
===================================================== */
const CONFIG = {
    weatherURL: "https://api.openweathermap.org/data/2.5", //diri gi-save ang main link sa OpenWeatherMap API nga kuhaan og weather data sa app.

    nominatimURL: "https://nominatim.openstreetmap.org", //mao ni ang link sa Nominatim (search engine sa OpenStreetMap) nga gamiton isip backup kon mangita og lugar o coordinates.

    photonURL: "https://photon.komoot.io", //mao ni ang link sa Photon, lain nga search API sa OpenStreetMap nga kasagarang gamiton para paspas ang pag-search og lugar.

    apiStorage: "biladtrack_api_key", // diri i-save ang API key sa user para sa weather service.
    favoriteStorage: "biladtrack_favorites", // Diri i-store ang listahan sa mga paborito nga lugar nga gi-save sa user.
    historyStorage: "biladtrack_history", // Diri i-keep ang record sa mga lugar nga bag-o lang gi-search sa user.
    selectedStorage: "biladtrack_selected_location", //Nag-save sa current nga lugar nga gipili sa user aron dili mawala bisan i-refresh ang page.
    themeStorage: "biladtrack_theme", // Light Mode o Dark Mode

    refreshInterval: 10 * 60 * 1000,

    requestTimeout: 15000
};

const PRESET_LOCATIONS = [
    { name: "Davao City", lat: 7.1907, lon: 125.4553 },
    { name: "Cagayan de Oro", lat: 8.4542, lon: 124.6319 },
    { name: "General Santos City", lat: 6.1164, lon: 125.1716 },
    { name: "Zamboanga City", lat: 6.9214, lon: 122.0790 },
    { name: "Cotabato City", lat: 7.2047, lon: 124.2310 },
    { name: "Butuan City", lat: 8.9495, lon: 125.5406 },
    { name: "Tagum City", lat: 7.4478, lon: 125.8094 },
    { name: "Ozamiz City", lat: 8.4822, lon: 123.8044 },
    { name: "Malaybalay City", lat: 8.1575, lon: 125.1278 }
];
/*
   Preliminary screening ranges for educational
   weather guidance only.

   These are not scientifically validated
   crop-drying standards.
*/
const CROP_GUIDE = {
    Rice: {
        minTemp: 25,
        maxTemp: 35,
        maxHumidity: 70
    },

    Corn: {
        minTemp: 25,
        maxTemp: 35,
        maxHumidity: 65
    },

    Coffee: {
        minTemp: 20,
        maxTemp: 30,
        maxHumidity: 65
    },

    Cacao: {
        minTemp: 25,
        maxTemp: 32,
        maxHumidity: 70
    },

    Coconut: {
        minTemp: 25,
        maxTemp: 35,
        maxHumidity: 75
    },

    Cassava: {
        minTemp: 25,
        maxTemp: 35,
        maxHumidity: 65
    },

    Abaca: {
        minTemp: 22,
        maxTemp: 32,
        maxHumidity: 70
    },

    Fish: {
        minTemp: 28,
        maxTemp: 35,
        maxHumidity: 60
    }
};

/* =====================================================
   2. SYSTEM STATE
===================================================== */

let apiKey = readStorage(CONFIG.apiStorage, "");

let map = null;

let roadLayer = null;

let satelliteLayer = null;

let currentMapLayer = "road";

let mapMarkers = [];

let selectedMarker = null;

let searchResultMarker = null;

let selectingFarm = false;

let selectedLocation = {
    name: "Davao City",
    address: "Davao City, Philippines",
    lat: 7.1907,
    lon: 125.4553
};

let currentWeather = null;

let forecastData = null;

let temperatureChart = null;

let rainChart = null;

let isLoadingWeather = false;

/* =====================================================
   3. DOM HELPERS
===================================================== */
const $ = selector => document.querySelector(selector);

const getElement = id => document.getElementById(id);


function setText(id, value) {
    const element = getElement(id);

    if (element) {
        element.textContent = value;
    }
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[character]));
}

function formatNumber(value, decimals = 0) {
    const number = Number(value);

    return Number.isFinite(number)
        ? number.toFixed(decimals)
        : "--";
}


function formatDate(dateValue) {
    return new Date(dateValue).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric"
    });
}


function formatTime(dateValue) {
    return new Date(dateValue).toLocaleTimeString("en-PH", {
        hour: "numeric",
        minute: "2-digit"
    });
}

/* =====================================================
   4. LOCAL STORAGE
===================================================== */

function readStorage(key, fallback = null) {
    try {
        const value = localStorage.getItem(key);

        return value === null ? fallback : value;

    } catch (error) {
        console.warn("Storage read failed:", error);

        return fallback;
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, value);

        return true;

    } catch (error) {
        console.warn("Storage write failed:", error);

        return false;
    }
}

function removeStorage(key) {
    try {
        localStorage.removeItem(key);

    } catch (error) {
        console.warn("Storage removal failed:", error);
    }
}

function readJSON(key, fallback = []) {
    try {
        return JSON.parse(
            readStorage(key, JSON.stringify(fallback))
        );

    } catch {
        return fallback;
    }
}

/* =====================================================
   5. NAVIGATION
===================================================== */

function showSection(sectionId) {
    const target = getElement(sectionId);

    if (!target || !target.classList.contains("section")) {
        return;
    }

    document.querySelectorAll(".section").forEach(section => {
        section.classList.remove("active");
    });

    target.classList.add("active");

    document.querySelectorAll("[data-section]").forEach(button => {
        const active = button.dataset.section === sectionId;

        if (button.classList.contains("nav-btn")) {
            button.classList.toggle("active", active);
        }
    });

    getElement("navLinks")?.classList.remove("open");

    getElement("menuToggle")?.setAttribute(
        "aria-expanded",
        "false"
    );

    if (sectionId === "mapSection") {
        initMap();

        setTimeout(() => {
            map?.invalidateSize();
        }, 150);
    }

    if (sectionId === "historySection") {
        renderHistory();
    }

    if (sectionId === "dashboard") {
        renderFavorites();
    }

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}

document.addEventListener("click", event => {
    const button = event.target.closest("[data-section]");

    if (!button) return;

    event.preventDefault();

    showSection(button.dataset.section);
});


getElement("menuToggle")?.addEventListener("click", () => {
    const nav = getElement("navLinks");

    if (!nav) return;

    const open = nav.classList.toggle("open");

    getElement("menuToggle")?.setAttribute(
        "aria-expanded",
        String(open)
    );
});

/* =====================================================
   6. DARK MODE
===================================================== */

function applyTheme(theme) {
    const dark = theme === "dark";

    document.body.classList.toggle("dark-mode", dark);

    setText("themeToggle", dark ? "☀️" : "🌙");

    getElement("themeToggle")?.setAttribute(
        "aria-label",
        dark ? "Switch to light mode" : "Switch to dark mode"
    );

    writeStorage(CONFIG.themeStorage, theme);
}

getElement("themeToggle")?.addEventListener("click", () => {
    const isDark = document.body.classList.contains("dark-mode");

    applyTheme(isDark ? "light" : "dark");
});


/* =====================================================
   7. API SETTINGS
===================================================== */

function openSettings() {
    const modal = getElement("settingsModal");

    if (!modal) return;

    const input = getElement("apiKeyInput");

    if (input) {
        input.value = apiKey;
    }

    setText(
        "apiKeyStatus",
        apiKey
            ? "An API key is currently saved in this browser."
            : "No API key has been saved."
    );

    modal.classList.remove("hidden");
}

function closeSettings() {
    getElement("settingsModal")?.classList.add("hidden");
}

getElement("openSettings")?.addEventListener("click", openSettings);

getElement("closeSettings")?.addEventListener("click", closeSettings);


getElement("settingsModal")?.addEventListener("click", event => {
    if (event.target.id === "settingsModal") {
        closeSettings();
    }
});

getElement("saveApiKey")?.addEventListener("click", async () => {
    const input = getElement("apiKeyInput");

    if (!input) return;

    const newKey = input.value.trim();

    if (newKey.length < 20 || /\s/.test(newKey)) {
        setText("apiKeyStatus", "Please enter a valid-looking API key.");

        return;
    }

    const previousKey = apiKey;

    apiKey = newKey;

    setText("apiKeyStatus", "Checking your OpenWeatherMap API key...");

    try {
        await fetchCurrentWeather(
            selectedLocation.lat,
            selectedLocation.lon
        );

        writeStorage(CONFIG.apiStorage, apiKey);

        setText(
            "apiKeyStatus",
            "API key connected successfully."
        );

        closeSettings();

        currentWeather = null;

        await refreshWeather();

    } catch (error) {
        apiKey = previousKey;

        setText(
            "apiKeyStatus",
            `API connection failed: ${error.message}`
        );
    }
});

getElement("removeApiKey")?.addEventListener("click", () => {
    apiKey = "";

    removeStorage(CONFIG.apiStorage);

    setText(
        "apiKeyStatus",
        "API key removed. Live weather is unavailable."
    );

    setText(
        "weatherStatus",
        "Add an API key to load live weather."
    );

    setText("temperatureValue", "--°C");
    setText("humidityValue", "--%");
    setText("rainValue", "-- mm");
    setText("windValue", "-- km/h");
    setText("cloudValue", "--%");
    setText("sunlightValue", "--");
    setText("conditionValue", "Unavailable");
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closeSettings();
    }
});

/* =====================================================
   8. API REQUEST HELPER
===================================================== */

async function requestJSON(url, timeout = CONFIG.requestTimeout) {
    const controller = new AbortController();

    const timer = window.setTimeout(
        () => controller.abort(),
        timeout
    );

    try {
        const response = await fetch(url, {
            method: "GET",

            headers: {
                "Accept": "application/json"
            },

            signal: controller.signal
        });

        let data = {};

        try {
            data = await response.json();

        } catch {
            throw new Error(
                "The server returned an invalid response."
            );
        }

        if (!response.ok) {
            throw new Error(
                data.message ||
                data.error ||
                `Server error: HTTP ${response.status}`
            );
        }

        return data;

    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error(
                "The request timed out. Please try again."
            );
        }

        if (error instanceof TypeError) {
            throw new Error(
                "Cannot connect to the service. Check your internet connection or browser network settings."
            );
        }

        throw error;

    } finally {
        window.clearTimeout(timer);
    }
}


/* =====================================================
   9. OPENWEATHERMAP API
===================================================== */

async function fetchCurrentWeather(lat, lon) {
    if (!apiKey) {
        throw new Error(
            "Please add your OpenWeatherMap API key."
        );
    }

    const url =
        `${CONFIG.weatherURL}/weather` +
        `?lat=${encodeURIComponent(lat)}` +
        `&lon=${encodeURIComponent(lon)}` +
        `&units=metric` +
        `&appid=${encodeURIComponent(apiKey)}`;

    return requestJSON(url);
}


async function fetchForecastData(lat, lon) {
    if (!apiKey) {
        throw new Error(
            "Please add your OpenWeatherMap API key."
        );
    }

    const url =
        `${CONFIG.weatherURL}/forecast` +
        `?lat=${encodeURIComponent(lat)}` +
        `&lon=${encodeURIComponent(lon)}` +
        `&units=metric` +
        `&appid=${encodeURIComponent(apiKey)}`;

    return requestJSON(url);
}


/* =====================================================
   10. WEATHER ICONS
===================================================== */

function getWeatherIcon(weatherId) {
    const id = Number(weatherId);

    if (id >= 200 && id < 300) return "⛈️";

    if (id >= 300 && id < 600) return "🌧️";

    if (id >= 600 && id < 700) return "🌨️";

    if (id >= 700 && id < 800) return "🌫️";

    if (id === 800) return "☀️";

    if (id > 800) return "☁️";

    return "🌤️";
}


/* =====================================================
   11. WEATHER DASHBOARD
===================================================== */

function updateWeatherDashboard(weather) {
    const main = weather.main || {};

    const weatherInfo = weather.weather?.[0] || {};

    const wind = weather.wind || {};

    const clouds = weather.clouds?.all ?? 0;

    const rain =
        weather.rain?.["1h"] ??
        weather.rain?.["3h"] ??
        0;

    const temperature = Number(main.temp);

    setText(
        "temperatureValue",
        `${formatNumber(temperature, 1)}°C`
    );

    setText(
        "humidityValue",
        `${formatNumber(main.humidity)}%`
    );

    setText(
        "rainValue",
        `${formatNumber(rain, 1)} mm`
    );

    setText(
        "windValue",
        `${formatNumber(Number(wind.speed || 0) * 3.6, 1)} km/h`
    );

    setText(
        "cloudValue",
        `${formatNumber(clouds)}%`
    );

    setText(
        "sunlightValue",
        clouds < 25
            ? "High"
            : clouds < 55
                ? "Moderate"
                : "Low"
    );

    setText(
        "conditionValue",
        weatherInfo.main || "Unavailable"
    );

    setText(
        "conditionDescription",
        weatherInfo.description || "No description available."
    );

    setText(
        "conditionIcon",
        getWeatherIcon(weatherInfo.id)
    );

    setText(
        "feelsLikeValue",
        `${formatNumber(main.feels_like, 1)}°C`
    );

    setText(
        "pressureValue",
        `${formatNumber(main.pressure)} hPa`
    );

    setText(
        "currentLocationName",
        `Selected location: ${selectedLocation.name}`
    );

    setText(
        "lastUpdated",
        `Updated at ${formatTime(new Date())}`
    );

    setText(
        "weatherStatus",
        `Weather successfully loaded for ${selectedLocation.name}.`
    );

    getElement("weatherStatus")?.classList.remove("error");

    renderWeatherAlerts(weather);

    saveHistory(weather);
}


/* =====================================================
   12. WEATHER ALERTS
===================================================== */

function renderWeatherAlerts(weather) {
    const container = getElement("weatherAlerts");

    if (!container) return;

    const alerts = [];

    const humidity = Number(weather.main?.humidity ?? 0);

    const temperature = Number(weather.main?.temp ?? 0);

    const weatherId = Number(weather.weather?.[0]?.id ?? 800);

    const rain =
        Number(weather.rain?.["1h"] ?? weather.rain?.["3h"] ?? 0);

    const wind = Number(weather.wind?.speed ?? 0) * 3.6;

    if (weatherId >= 200 && weatherId < 600) {
        alerts.push({
            type: "danger",
            icon: "🌧️",
            title: "Rain or storm conditions",
            message: "Protect drying products from rain. Check local conditions."
        });
    }

    if (rain > 0) {
        alerts.push({
            type: "danger",
            icon: "☔",
            title: "Rainfall reported",
            message: `${rain.toFixed(1)} mm of recent rainfall was reported.`
        });
    }

    if (humidity >= 80) {
        alerts.push({
            type: "warning",
            icon: "💧",
            title: "High humidity",
            message: "Drying may take longer under humid conditions."
        });
    }

    if (temperature >= 36) {
        alerts.push({
            type: "warning",
            icon: "🌡️",
            title: "High temperature",
            message: "Monitor crop quality and avoid excessive heat exposure."
        });
    }

    if (wind >= 35) {
        alerts.push({
            type: "warning",
            icon: "💨",
            title: "Strong wind",
            message: "Secure drying trays and lightweight covers."
        });
    }

    if (alerts.length === 0) {
        alerts.push({
            type: "success",
            icon: "🌱",
            title: "No major weather warning",
            message: "No major warning was detected in the current weather data."
        });
    }

    container.innerHTML = alerts.map(alert => `
        <div class="alert-item ${alert.type}">
            <span class="alert-icon">${alert.icon}</span>

            <div>
                <strong>${escapeHTML(alert.title)}</strong>
                <span>${escapeHTML(alert.message)}</span>
            </div>
        </div>
    `).join("");
}


/* =====================================================
   13. WEATHER HISTORY
===================================================== */

function saveHistory(weather) {
    const history = readJSON(CONFIG.historyStorage, []);

    const record = {
        date: new Date().toISOString(),

        location: selectedLocation.name,

        temperature: Number(weather.main?.temp ?? 0),

        humidity: Number(weather.main?.humidity ?? 0),

        rain: Number(
            weather.rain?.["1h"] ??
            weather.rain?.["3h"] ??
            0
        ),

        condition: weather.weather?.[0]?.description || "Unknown"
    };

    history.unshift(record);

    writeStorage(
        CONFIG.historyStorage,
        JSON.stringify(history.slice(0, 50))
    );

    renderHistory();
}


function renderHistory() {
    const history = readJSON(CONFIG.historyStorage, []);

    const body = getElement("historyTableBody");

    if (!body) return;

    if (history.length === 0) {
        body.innerHTML = `
            <tr>
                <td colspan="6" class="empty-cell">
                    No weather records yet.
                </td>
            </tr>
        `;

        return;
    }

    body.innerHTML = history.map(record => `
        <tr>
            <td>
                ${escapeHTML(formatDate(record.date))}
                ${escapeHTML(formatTime(record.date))}
            </td>

            <td>${escapeHTML(record.location)}</td>

            <td>${formatNumber(record.temperature, 1)}°C</td>

            <td>${formatNumber(record.humidity)}%</td>

            <td>${formatNumber(record.rain, 1)} mm</td>

            <td>${escapeHTML(record.condition)}</td>
        </tr>
    `).join("");
}


/* Export history to CSV */

getElement("exportHistory")?.addEventListener("click", () => {
    const history = readJSON(CONFIG.historyStorage, []);

    if (!history.length) {
        alert("There are no weather records to export.");

        return;
    }

    const columns = [
        "Date",
        "Location",
        "Temperature C",
        "Humidity %",
        "Rainfall mm",
        "Condition"
    ];

    const rows = history.map(record => [
        record.date,
        record.location,
        record.temperature,
        record.humidity,
        record.rain,
        record.condition
    ]);

    const csvCell = value =>
        `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [
        columns.map(csvCell).join(","),
        ...rows.map(row => row.map(csvCell).join(","))
    ].join("\r\n");

    const blob = new Blob(
        ["\uFEFF" + csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = "biladtrack-weather-history.csv";

    document.body.appendChild(link);

    link.click();

    link.remove();

    URL.revokeObjectURL(url);
});


getElement("clearHistory")?.addEventListener("click", () => {
    if (!confirm("Are you sure you want to clear all saved weather history?")) {
        return;
    }

    removeStorage(CONFIG.historyStorage);

    renderHistory();
});


/* =====================================================
   14. FORECAST GROUPING
===================================================== */

function groupForecastByDay(data) {
    const groups = {};

    (data.list || []).forEach(item => {
        const date = item.dt_txt.split(" ")[0];

        if (!groups[date]) {
            groups[date] = [];
        }

        groups[date].push(item);
    });

    return Object.entries(groups).slice(0, 5).map(([date, entries]) => {
        const temperatures = entries.map(item =>
            Number(item.main.temp)
        );

        const averageTemp =
            temperatures.reduce((sum, value) => sum + value, 0) /
            temperatures.length;

        const maxTemp = Math.max(...temperatures);

        const minTemp = Math.min(...temperatures);

        const rainProbability = Math.max(
            ...entries.map(item => Number(item.pop || 0))
        ) * 100;

        const midday = entries.reduce((best, item) => {
            const hour = Number(item.dt_txt.slice(11, 13));

            const bestHour = Number(best.dt_txt.slice(11, 13));

            return Math.abs(hour - 12) < Math.abs(bestHour - 12)
                ? item
                : best;
        });

        return {
            date,
            entries,
            averageTemp,
            maxTemp,
            minTemp,
            rainProbability,
            midday
        };
    });
}


/* =====================================================
   15. FORECAST DISPLAY
===================================================== */

function renderForecast(data) {
    const container = getElement("forecastResult");

    if (!container) return;

    const days = groupForecastByDay(data);

    if (!days.length) {
        container.innerHTML = `
            <div class="empty-state">
                No forecast data is available.
            </div>
        `;

        return;
    }

    container.innerHTML = days.map(day => {
        const weather = day.midday.weather?.[0] || {};

        const dateLabel = new Date(
            `${day.date}T12:00:00`
        ).toLocaleDateString("en-PH", {
            weekday: "short",
            month: "short",
            day: "numeric"
        });

        return `
            <article class="forecast-card">

                <div class="forecast-date">
                    ${escapeHTML(dateLabel)}
                </div>

                <div class="forecast-icon">
                    ${getWeatherIcon(weather.id)}
                </div>

                <div class="forecast-temp">
                    ${Math.round(day.averageTemp)}°C
                </div>

                <div class="forecast-desc">
                    ${escapeHTML(weather.description || "Unknown")}
                </div>

                <div class="forecast-detail">
                    <div>High: ${Math.round(day.maxTemp)}°C</div>
                    <div>Low: ${Math.round(day.minTemp)}°C</div>
                    <div>Rain chance: ${Math.round(day.rainProbability)}%</div>
                </div>

            </article>
        `;
    }).join("");

    renderCharts(days);

    setText(
        "forecastTitle",
        `Five-Day Forecast — ${selectedLocation.name}`
    );

    setText(
        "forecastSubtitle",
        "Daily estimates based on the available three-hour forecast readings."
    );
}


/* =====================================================
   16. FORECAST CHARTS
===================================================== */

function renderCharts(days) {
    if (!window.Chart) return;

    const labels = days.map(day =>
        new Date(`${day.date}T12:00:00`).toLocaleDateString("en-PH", {
            weekday: "short"
        })
    );

    const temperatures = days.map(day =>
        Number(day.averageTemp.toFixed(1))
    );

    const rain = days.map(day =>
        Number(day.rainProbability.toFixed(0))
    );

    if (temperatureChart) {
        temperatureChart.destroy();
    }

    if (rainChart) {
        rainChart.destroy();
    }

    const temperatureCanvas = getElement("temperatureChart");

    if (temperatureCanvas) {
        temperatureChart = new Chart(temperatureCanvas, {
            type: "line",

            data: {
                labels,

                datasets: [{
                    label: "Average temperature (°C)",
                    data: temperatures,
                    borderColor: "#23845b",
                    backgroundColor: "rgba(35,132,91,0.13)",
                    fill: true,
                    tension: 0.35,
                    pointRadius: 4
                }]
            },

            options: {
                responsive: true,
                maintainAspectRatio: false,

                plugins: {
                    legend: {
                        display: true
                    }
                },

                scales: {
                    y: {
                        title: {
                            display: true,
                            text: "Temperature (°C)"
                        }
                    }
                }
            }
        });
    }

    const rainCanvas = getElement("rainChart");

    if (rainCanvas) {
        rainChart = new Chart(rainCanvas, {
            type: "bar",

            data: {
                labels,

                datasets: [{
                    label: "Rain probability (%)",
                    data: rain,
                    backgroundColor: "#4c9bd6",
                    borderRadius: 7
                }]
            },

            options: {
                responsive: true,
                maintainAspectRatio: false,

                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,

                        title: {
                            display: true,
                            text: "Probability (%)"
                        }
                    }
                }
            }
        });
    }
}


/* =====================================================
   17. CROP-SPECIFIC DRYING ANALYSIS
===================================================== */

function calculateCropScore(
    weather,
    crop,
    method,
    rainProbability = 0
) {
    const guide = CROP_GUIDE[crop];

    if (!guide) return null;

    const temperature = Number(weather.main?.temp);

    const humidity = Number(weather.main?.humidity);

    const clouds = Number(weather.clouds?.all ?? 50);

    const rainAmount = Number(
        weather.rain?.["1h"] ??
        weather.rain?.["3h"] ??
        0
    );

    const weatherId = Number(weather.weather?.[0]?.id ?? 800);

    let score = 0;

    /* Temperature score: 25 points */

    if (
        temperature >= guide.minTemp &&
        temperature <= guide.maxTemp
    ) {
        score += 25;

    } else if (
        temperature >= guide.minTemp - 5 &&
        temperature <= guide.maxTemp + 5
    ) {
        score += 15;

    } else {
        score += 5;
    }


    /* Humidity score: 25 points */

    if (humidity <= guide.maxHumidity) {
        score += 25;

    } else if (humidity <= guide.maxHumidity + 10) {
        score += 15;

    } else if (humidity <= 90) {
        score += 5;
    }


    /* Cloud score: 25 points */

    if (clouds < 20) {
        score += 25;

    } else if (clouds < 40) {
        score += 20;

    } else if (clouds < 60) {
        score += 13;

    } else if (clouds < 80) {
        score += 6;
    }


    /* Rain score: 25 points */

    if (rainAmount <= 0 && rainProbability < 10) {
        score += 25;

    } else if (rainAmount <= 0 && rainProbability < 30) {
        score += 18;

    } else if (rainProbability < 50) {
        score += 10;
    }


    /*
       Covered solar drying may reduce direct exposure
       to unexpected rain, but it does not remove
       humidity or ventilation concerns.
    */

    if (method === "covered" && rainProbability >= 30) {
        score = Math.min(75, score + 5);
    }


    /* Heavy rain or thunderstorm warning */

    if (
        (weatherId >= 200 && weatherId < 600) ||
        rainAmount >= 1 ||
        rainProbability >= 80
    ) {
        score = Math.min(score, 39);
    }

    return Math.max(0, Math.min(100, Math.round(score)));
}


function getScoreClassification(score) {
    if (score >= 80) {
        return {
            label: "Favorable",
            color: "#16834a",
            advice: "Weather conditions appear more favorable for drying. Continue monitoring local conditions."
        };
    }

    if (score >= 60) {
        return {
            label: "Moderately favorable",
            color: "#84a92d",
            advice: "Some conditions are suitable, but monitor humidity, cloud cover, and possible rain."
        };
    }

    if (score >= 40) {
        return {
            label: "Limited suitability",
            color: "#d99b17",
            advice: "Drying may be slower. Consider a protected or covered drying area."
        };
    }

    return {
        label: "Unfavorable",
        color: "#d74747",
        advice: "Open-air drying is not recommended under the current conditions. Protect the product."
    };
}


function getRecommendations(
    weather,
    score,
    method,
    rainProbability
) {
    const recommendations = [];

    const humidity = Number(weather.main?.humidity ?? 0);

    const clouds = Number(weather.clouds?.all ?? 0);

    const temperature = Number(weather.main?.temp ?? 0);

    const rain = Number(
        weather.rain?.["1h"] ??
        weather.rain?.["3h"] ??
        0
    );

    if (rain > 0 || rainProbability >= 50) {
        recommendations.push({
            icon: "☔",
            text: "Prepare a rain cover or move products to a protected drying area."
        });
    }

    if (humidity >= 75) {
        recommendations.push({
            icon: "💧",
            text: "High humidity may slow drying. Check product moisture and drying progress."
        });
    }

    if (clouds >= 60) {
        recommendations.push({
            icon: "☁️",
            text: "Cloud cover is relatively high. Do not assume strong sunlight will continue."
        });
    }

    if (temperature >= 36) {
        recommendations.push({
            icon: "🌡️",
            text: "Monitor product temperature and quality. Avoid excessive heat exposure."
        });
    }

    if (method === "covered") {
        recommendations.push({
            icon: "🏠",
            text: "Maintain airflow in the covered dryer and prevent moisture from becoming trapped."
        });
    }

    if (score >= 80) {
        recommendations.push({
            icon: "🌞",
            text: "Conditions appear favorable, but continue checking the forecast during drying."
        });
    }

    if (recommendations.length === 0) {
        recommendations.push({
            icon: "🌱",
            text: "Keep checking local weather and follow the recommended post-harvest handling procedure."
        });
    }

    return recommendations;
}


function runDryingAnalysis() {
    if (!currentWeather) {
        alert("Load current weather information first.");

        return;
    }

    const cropElement = getElement("cropSelect");

    const methodElement = getElement("dryingMethod");

    if (!cropElement || !methodElement) {
        console.error("Crop analysis HTML elements are missing.");

        return;
    }

    const crop = cropElement.value;

    const method = methodElement.value;

    const days = forecastData
        ? groupForecastByDay(forecastData)
        : [];

    const rainProbability = days.length
        ? Math.max(...days.map(day => day.rainProbability))
        : 0;

    const score = calculateCropScore(
        currentWeather,
        crop,
        method,
        rainProbability
    );

    if (score === null) {
        alert("Please select a supported crop.");

        return;
    }

    const classification = getScoreClassification(score);

    const factors = [
        {
            label: "Temperature",
            value: `${formatNumber(currentWeather.main.temp, 1)}°C`
        },
        {
            label: "Humidity",
            value: `${formatNumber(currentWeather.main.humidity)}%`
        },
        {
            label: "Cloud cover",
            value: `${formatNumber(currentWeather.clouds?.all ?? 0)}%`
        },
        {
            label: "Forecast rain chance",
            value: `${Math.round(rainProbability)}%`
        }
    ];

    setText("analysisCropName", `${crop} Drying Analysis`);

    setText("suitabilityScore", score);

    setText("suitabilityLabel", classification.label);

    setText("suitabilityAdvice", classification.advice);

    const circle = getElement("scoreCircle");

    if (circle) {
        circle.style.borderColor = classification.color;
    }

    const progress = getElement("suitabilityProgress");

    if (progress) {
        progress.style.width = `${score}%`;

        progress.style.background = classification.color;
    }

    const factorContainer = getElement("analysisFactors");

    if (factorContainer) {
        factorContainer.innerHTML = factors.map(factor => `
            <div class="factor-item">
                <span>${escapeHTML(factor.label)}</span>
                <strong>${escapeHTML(factor.value)}</strong>
            </div>
        `).join("");
    }

    const recommendations = getRecommendations(
        currentWeather,
        score,
        method,
        rainProbability
    );

    const recommendationContainer = getElement("dryingRecommendations");

    if (recommendationContainer) {
        recommendationContainer.innerHTML =
            recommendations.map(item => `
                <div class="recommendation-item">
                    <span>${item.icon}</span>
                    <div>${escapeHTML(item.text)}</div>
                </div>
            `).join("");
    }
}


getElement("calculateDrying")?.addEventListener(
    "click",
    runDryingAnalysis
);


/* =====================================================
   18. LOCATION SEARCH HELPERS
===================================================== */

/*
   Creates a readable address from Photon results.
*/

function buildLocationAddress(properties = {}) {
    const parts = [
        properties.name,
        properties.district,
        properties.city,
        properties.county,
        properties.state,
        properties.country
    ];

    return [...new Set(
        parts
            .filter(Boolean)
            .map(part => String(part).trim())
    )].join(", ");
}


/*
   Convert Photon GeoJSON results into a consistent format.
*/

function convertPhotonResults(data) {
    const features = data.features || [];

    return features
        .filter(feature => {
            const properties = feature.properties || {};

            const countryCode = String(
                properties.countrycode || ""
            ).toLowerCase();

            const country = String(
                properties.country || ""
            ).toLowerCase();

            /*
               Keep Philippine results.
               If country metadata is missing, the
               Philippines-specific search query is
               still used to limit results.
            */

            return (
                countryCode === "ph" ||
                country.includes("philippines") ||
                (!countryCode && !country)
            );
        })
        .map(feature => {
            const coordinates =
                feature.geometry?.coordinates || [];

            return {
                lat: Number(coordinates[1]),

                lon: Number(coordinates[0]),

                display_name: buildLocationAddress(
                    feature.properties || {}
                ),

                source: "Photon"
            };
        })
        .filter(result =>
            Number.isFinite(result.lat) &&
            Number.isFinite(result.lon) &&
            result.display_name
        );
}


/* =====================================================
   19. PHOTON LOCATION SEARCH
===================================================== */

async function searchPhoton(query) {
    const url =
        `${CONFIG.photonURL}/api/` +
        `?q=${encodeURIComponent(query)}` +
        `&limit=10` +
        `&lang=en`;

    const data = await requestJSON(url);

    return convertPhotonResults(data);
}


/* =====================================================
   20. NOMINATIM BACKUP SEARCH
===================================================== */

async function searchNominatim(query) {
    const url =
        `${CONFIG.nominatimURL}/search` +
        `?format=jsonv2` +
        `&addressdetails=1` +
        `&countrycodes=ph` +
        `&limit=10` +
        `&q=${encodeURIComponent(query)}`;

    const data = await requestJSON(url);

    return (Array.isArray(data) ? data : [])
        .map(result => ({
            lat: Number(result.lat),

            lon: Number(result.lon),

            display_name: result.display_name,

            source: "OpenStreetMap"
        }))
        .filter(result =>
            Number.isFinite(result.lat) &&
            Number.isFinite(result.lon) &&
            result.display_name
        );
}


/* =====================================================
   21. IMPROVED LOCATION SEARCH
===================================================== */

async function searchMapLocation() {
    const input = getElement("locationSearch");

    const resultsContainer = getElement("searchResults");

    const button = getElement("searchLocation");

    if (!input || !resultsContainer || !button) {
        console.error(
            "Map search elements are missing. Check your HTML IDs."
        );

        return;
    }

    const originalQuery = input.value.trim();

    if (!originalQuery) {
        setText(
            "mapStatus",
            "Please enter a barangay, municipality, or city."
        );

        input.focus();

        return;
    }

    /*
       Add Philippines to the search query
       when the user does not include it.
    */

    const query = /philippines/i.test(originalQuery)
        ? originalQuery
        : `${originalQuery}, Philippines`;

    resultsContainer.innerHTML = "";

    setText("mapStatus", "Searching for your location...");

    button.disabled = true;

    button.textContent = "Searching...";

    let results = [];

    let searchSource = "";

    let photonError = null;

    let nominatimError = null;

    try {
        /*
           FIRST: Try Photon.
        */

        try {
            results = await searchPhoton(query);

            if (results.length > 0) {
                searchSource = "Photon";
            }

        } catch (error) {
            photonError = error;

            console.warn(
                "Photon search unavailable:",
                error.message
            );
        }


        /*
           SECOND: Try Nominatim if Photon
           fails or returns no results.
        */

        if (results.length === 0) {
            try {
                results = await searchNominatim(query);

                if (results.length > 0) {
                    searchSource = "OpenStreetMap";
                }

            } catch (error) {
                nominatimError = error;

                console.warn(
                    "Nominatim search unavailable:",
                    error.message
                );
            }
        }


        /*
           THIRD: Display a useful message
           when neither service returns results.
        */

        if (results.length === 0) {
            if (photonError && nominatimError) {
                setText(
                    "mapStatus",
                    "Both location services are unavailable. Check your internet connection and try again."
                );

            } else {
                setText(
                    "mapStatus",
                    "No matching location was found. Try including the barangay, municipality, and province."
                );
            }

            return;
        }


        /*
           DISPLAY SEARCH RESULTS.
        */

        resultsContainer.innerHTML = "";

        results.forEach(result => {
            const item = document.createElement("button");

            item.type = "button";

            item.className = "search-result";

            item.textContent = result.display_name;

            item.addEventListener("click", () => {
                const lat = Number(result.lat);

                const lon = Number(result.lon);

                if (
                    !Number.isFinite(lat) ||
                    !Number.isFinite(lon)
                ) {
                    setText(
                        "mapStatus",
                        "The selected search result has invalid coordinates."
                    );

                    return;
                }

                /*
                   Open the map.
                */

                initMap();

                if (!map) {
                    setText(
                        "mapStatus",
                        "The map could not be loaded. Please refresh the page."
                    );

                    return;
                }

                showSection("mapSection");

                selectingFarm = true;

                /*
                   Remove previous search marker.
                */

                if (searchResultMarker) {
                    map.removeLayer(searchResultMarker);

                    searchResultMarker = null;
                }


                /*
                   Show the searched area.
                */

                searchResultMarker = L.circleMarker(
                    [lat, lon],
                    {
                        radius: 10,
                        color: "#ffffff",
                        weight: 3,
                        fillColor: "#e6a817",
                        fillOpacity: 1
                    }
                ).addTo(map);

                searchResultMarker.bindPopup(`
                    <strong>${escapeHTML(result.display_name)}</strong>
                    <br>
                    Search area.
                    <br>
                    Click your actual drying area on the map.
                `).openPopup();


                /*
                   Move the map to the search result.
                */

                map.flyTo(
                    [lat, lon],
                    15,
                    {
                        animate: true,
                        duration: 1.5
                    }
                );


                setText(
                    "mapStatus",
                    "Location found! Click the exact point of your farm or drying area on the map."
                );

                setText(
                    "mapLocationLabel",
                    result.display_name
                );


                /*
                   Clear search result list.
                */

                resultsContainer.innerHTML = "";
            });

            resultsContainer.appendChild(item);
        });


        setText(
            "mapStatus",
            `${results.length} location result(s) found using ${searchSource}. Select one to view it on the map.`
        );

    } catch (error) {
        console.error("Location search failed:", error);

        setText(
            "mapStatus",
            `Location search error: ${error.message}`
        );

    } finally {
        button.disabled = false;

        button.textContent = "🔍 Search";
    }
}

/* Search button */

getElement("searchLocation")?.addEventListener(
    "click",
    searchMapLocation
);

/* Enter key search */

getElement("locationSearch")?.addEventListener(
    "keydown",
    event => {
        if (event.key === "Enter") {
            event.preventDefault();

            searchMapLocation();
        }
    }
);


/* =====================================================
   22. REVERSE GEOCODING
===================================================== */
/*
   Identify the barangay or nearby place after
   the farmer clicks the map.
*/

async function reverseGeocodeLocation(lat, lon) {
    let name = "Selected Farm Location";

    let fullAddress = "Selected map point, Philippines";


    /*
       FIRST: Photon reverse search.
    */


    try {
        const photonURL =
            `${CONFIG.photonURL}/reverse` +
            `?lat=${encodeURIComponent(lat)}` +
            `&lon=${encodeURIComponent(lon)}`;

        const photonData = await requestJSON(photonURL);

        const properties =
            photonData.features?.[0]?.properties;

        if (properties) {
            name =
                properties.name ||
                properties.district ||
                properties.city ||
                properties.county ||
                name;

            fullAddress = buildLocationAddress(properties);

            if (!fullAddress) {
                fullAddress = "Selected map point, Philippines";
            }
        }

    } catch (error) {
        console.warn(
            "Photon reverse geocoding failed:",
            error.message
        );
    }


    /*
       SECOND: Nominatim reverse search.
    */

    if (fullAddress === "Selected map point, Philippines") {
        try {
            const nominatimURL =
                `${CONFIG.nominatimURL}/reverse` +
                `?format=jsonv2` +
                `&addressdetails=1` +
                `&lat=${encodeURIComponent(lat)}` +
                `&lon=${encodeURIComponent(lon)}`;

            const result = await requestJSON(nominatimURL);

            const address = result.address || {};

            name =
                address.barangay ||
                address.village ||
                address.suburb ||
                address.town ||
                address.city ||
                address.municipality ||
                address.county ||
                name;

            fullAddress =
                result.display_name ||
                `${name}, Philippines`;

        } catch (error) {
            console.warn(
                "Nominatim reverse geocoding failed:",
                error.message
            );
        }
    }

    return {
        name,
        address: fullAddress,
        lat,
        lon
    };
}


/* =====================================================
   23. INTERACTIVE MAP 
===================================================== */

function initMap() {
    if (map) return;

    if (!window.L) {
        setText(
            "mapStatus",
            "Map library could not load. Check your internet connection."
        );

        return;
    }

    const container = getElement("mapContainer");

    if (!container) {
        console.error("Map container #mapContainer was not found.");

        return;
    }

    map = L.map(container, {
        zoomControl: true,
        scrollWheelZoom: true
    }).setView([7.5, 125.0], 7);


    /* Road map layer */

    roadLayer = L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            maxZoom: 19,

            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }
    );


    /* Satellite map layer */

    satelliteLayer = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
            maxZoom: 19,

            attribution: "Tiles &copy; Esri"
        }
    );


    roadLayer.addTo(map);

    L.control.scale().addTo(map);


    /* Preset location markers */

    PRESET_LOCATIONS.forEach(place => {
        const marker = L.circleMarker(
            [place.lat, place.lon],
            {
                radius: 8,
                color: "#ffffff",
                weight: 2,
                fillColor: "#23845b",
                fillOpacity: 0.95
            }
        ).addTo(map);

        marker.bindPopup(`
            <strong>${escapeHTML(place.name)}</strong>
            <br>
            Candidate monitoring location.
            <br><br>

            <button
                type="button"
                class="popup-select-location"
                data-lat="${place.lat}"
                data-lon="${place.lon}"
                data-name="${escapeHTML(place.name)}">

                Select this location

            </button>
        `);

        mapMarkers.push(marker);
    });


    /*
       FARM LOCATION SELECTION

       The farmer searches for a barangay or city,
       then clicks the actual farm location.
    */

    map.on("click", async event => {
        if (!selectingFarm) return;

        const lat = event.latlng.lat;

        const lon = event.latlng.lng;

        setText(
            "mapStatus",
            "Identifying your selected farm location..."
        );

        /*
           Prevent another map selection while
           the current point is being identified.
        */

        selectingFarm = false;

        const location = await reverseGeocodeLocation(lat, lon);

        selectFarmLocation(location);

        setText(
            "mapStatus",
            "Farm location selected. Loading weather..."
        );

        await refreshWeather();
    });


    /*
       Restore saved marker.
    */

    if (selectedLocation) {
        addSelectedMarker();
    }


    setTimeout(() => {
        map.invalidateSize();
    }, 200);
}


/* =====================================================
   24. SELECT FARM LOCATION
===================================================== */

function selectFarmLocation(location) {
    const lat = Number(location.lat);

    const lon = Number(location.lon);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon)
    ) {
        setText(
            "mapStatus",
            "Invalid map coordinates. Please select another point."
        );

        return;
    }

    selectedLocation = {
        name: location.name || "Selected Farm Location",

        address: location.address || "Selected map point",

        lat,

        lon
    };

    selectingFarm = false;

    writeStorage(
        CONFIG.selectedStorage,
        JSON.stringify(selectedLocation)
    );


    setText(
        "selectedLocationName",
        selectedLocation.name
    );

    setText(
        "selectedLocationAddress",
        selectedLocation.address
    );

    setText(
        "mapLocationLabel",
        selectedLocation.name
    );

    const saveButton = getElement("saveFavorite");

    if (saveButton) {
        saveButton.disabled = false;
    }

    const analyzeButton = getElement("analyzeSelected");

    if (analyzeButton) {
        analyzeButton.disabled = false;
    }


    addSelectedMarker();


    setText(
        "mapStatus",
        `Selected: ${selectedLocation.name}`
    );

    setText(
        "currentLocationName",
        `Selected location: ${selectedLocation.name}`
    );

    setText(
        "forecastTitle",
        `Five-Day Forecast — ${selectedLocation.name}`
    );
}

/* =====================================================
   25. DRAGGABLE SELECTED FARM MARKER
===================================================== */

function addSelectedMarker() {

    if (!map || !selectedLocation) return;

    // Remove previous marker
    if (selectedMarker) {
        map.removeLayer(selectedMarker);
    }

    // Create draggable marker
    selectedMarker = L.marker(
        [
            selectedLocation.lat,
            selectedLocation.lon
        ],
        {
            draggable: true,
            autoPan: true,
            title: "Drag to your exact crop drying location"
        }
    ).addTo(map);

    // Marker popup
    selectedMarker.bindPopup(`
        <div style="min-width:180px;">
            <strong style="color:#176b45;">
                📍 ${escapeHTML(selectedLocation.name)}
            </strong>

            <p style="margin:6px 0;">
                Your selected crop drying area.
            </p>

            <small>
                ✋ Drag this marker to adjust your exact location.
            </small>
        </div>
    `);

    // Show popup automatically
    selectedMarker.openPopup();

    // Listen when farmer finishes dragging
    selectedMarker.on("dragend", async function(event) {

        const marker = event.target;

        const position = marker.getLatLng();

        const lat = position.lat;
        const lon = position.lng;

        setText(
            "mapStatus",
            "📍 Updating your exact drying location..."
        );

        try {

            // Identify the new barangay or nearby place
            const location = await reverseGeocodeLocation(
                lat,
                lon
            );

            // Update selected location and save coordinates
            selectFarmLocation({
                name: location.name,
                address: location.address,
                lat: lat,
                lon: lon
            });

            // Keep map centered on the new location
            map.panTo([lat, lon]);

            setText(
                "mapStatus",
                "✅ Drying location successfully updated!"
            );

            // Refresh weather for the new coordinates
            await refreshWeather();

        } catch (error) {

            console.error("Marker update error:", error);

            // Preserve the manually selected coordinates
            selectFarmLocation({
                name: "Custom Drying Location",
                address: `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
                lat: lat,
                lon: lon
            });

            setText(
                "mapStatus",
                "Location updated. Nearby place identification is unavailable."
            );

            await refreshWeather();
        }

    });

}

/* =====================================================
   26. PRESET MARKER SELECTION
===================================================== */

document.addEventListener("click", event => {
    const button = event.target.closest(".popup-select-location");

    if (!button) return;

    const lat = Number(button.dataset.lat);

    const lon = Number(button.dataset.lon);

    const name = button.dataset.name;

    selectFarmLocation({
        name,
        address: `${name}, Philippines`,
        lat,
        lon
    });

    map?.flyTo([lat, lon], 14);

    refreshWeather();
});


/* =====================================================
   27. MAP LAYER CONTROLS
===================================================== */

getElement("roadLayerBtn")?.addEventListener("click", () => {
    initMap();

    if (!map) return;

    if (currentMapLayer === "satellite") {
        map.removeLayer(satelliteLayer);
    }

    roadLayer.addTo(map);

    currentMapLayer = "road";

    getElement("roadLayerBtn").className =
        "btn btn-small btn-primary";

    getElement("satelliteLayerBtn").className =
        "btn btn-small btn-outline";
});


getElement("satelliteLayerBtn")?.addEventListener("click", () => {
    initMap();

    if (!map) return;

    if (currentMapLayer === "road") {
        map.removeLayer(roadLayer);
    }

    satelliteLayer.addTo(map);

    currentMapLayer = "satellite";

    getElement("satelliteLayerBtn").className =
        "btn btn-small btn-primary";

    getElement("roadLayerBtn").className =
        "btn btn-small btn-outline";
});


/* Cancel farm selection */

getElement("cancelMapSelection")?.addEventListener("click", () => {
    selectingFarm = false;

    setText(
        "mapStatus",
        "Map selection cancelled."
    );
});


/* =====================================================
   28. QUICK PRESET LOCATIONS
===================================================== */

getElement("presetLocation")?.addEventListener("change", event => {
    const value = event.target.value;

    if (!value) return;

    const [coordinates, name] = value.split("|");

    if (!coordinates || !name) {
        setText(
            "mapStatus",
            "Invalid preset location."
        );

        return;
    }

    const [lat, lon] = coordinates.split(",").map(Number);

    const place = PRESET_LOCATIONS.find(item =>
        item.name === name
    );

    selectFarmLocation({
        name,
        address: `${name}, Philippines`,
        lat,
        lon
    });

    initMap();

    if (map) {
        showSection("mapSection");

        map.flyTo([lat, lon], 13);
    }

    if (place) {
        setText(
            "mapStatus",
            `Selected preset: ${place.name}`
        );
    }

    refreshWeather();
});


/* =====================================================
   29. SELECTED LOCATION CONTROLS
===================================================== */

getElement("clearSelected")?.addEventListener("click", () => {
    selectedLocation = null;

    currentWeather = null;

    forecastData = null;

    selectingFarm = false;

    if (selectedMarker && map) {
        map.removeLayer(selectedMarker);

        selectedMarker = null;
    }

    if (searchResultMarker && map) {
        map.removeLayer(searchResultMarker);

        searchResultMarker = null;
    }

    removeStorage(CONFIG.selectedStorage);

    setText(
        "selectedLocationName",
        "No location selected"
    );

    setText(
        "selectedLocationAddress",
        "Search and click a point on the map to select your farm."
    );

    setText(
        "mapLocationLabel",
        "No location selected"
    );

    setText(
        "currentLocationName",
        "No location selected"
    );

    const saveButton = getElement("saveFavorite");

    if (saveButton) {
        saveButton.disabled = true;
    }

    const analyzeButton = getElement("analyzeSelected");

    if (analyzeButton) {
        analyzeButton.disabled = true;
    }

    setText(
        "weatherStatus",
        "Please select a farm location."
    );

    setText(
        "mapStatus",
        "Selected location cleared."
    );
});


getElement("analyzeSelected")?.addEventListener("click", async () => {
    if (!selectedLocation) {
        alert("Please select a farm location first.");

        return;
    }

    await refreshWeather();

    if (currentWeather) {
        showSection("analysisSection");

        runDryingAnalysis();
    }
});


/* =====================================================
   30. FAVORITE LOCATIONS
===================================================== */

function getFavorites() {
    return readJSON(CONFIG.favoriteStorage, []);
}


function saveFavorite() {
    if (!selectedLocation) {
        alert("Please select a farm location first.");

        return;
    }

    const favorites = getFavorites();

    const exists = favorites.some(item =>
        Math.abs(Number(item.lat) - selectedLocation.lat) < 0.00001 &&
        Math.abs(Number(item.lon) - selectedLocation.lon) < 0.00001
    );

    if (exists) {
        alert("This location is already in your favorites.");

        return;
    }

    favorites.push(selectedLocation);

    writeStorage(
        CONFIG.favoriteStorage,
        JSON.stringify(favorites)
    );

    renderFavorites();

    alert("Farm location saved to favorites.");
}


getElement("saveFavorite")?.addEventListener(
    "click",
    saveFavorite
);


function renderFavorites() {
    const container = getElement("favoriteLocations");

    if (!container) return;

    const favorites = getFavorites();

    if (favorites.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                No saved locations yet.
                Select a farm location and save it as a favorite.
            </div>
        `;

        return;
    }

    container.innerHTML = favorites.map((item, index) => `
        <article class="favorite-card">

            <h3>📍 ${escapeHTML(item.name)}</h3>

            <p>
                ${escapeHTML(item.address || "Saved farm location")}
            </p>

            <div class="button-row">

                <button
                    class="btn btn-primary"
                    data-favorite-action="open"
                    data-index="${index}">

                    Open

                </button>

                <button
                    class="btn btn-danger-outline"
                    data-favorite-action="remove"
                    data-index="${index}">

                    Remove

                </button>

            </div>

        </article>
    `).join("");
}


/* Favorite button actions */

document.addEventListener("click", event => {
    const button = event.target.closest("[data-favorite-action]");

    if (!button) return;

    const index = Number(button.dataset.index);

    const action = button.dataset.favoriteAction;

    const favorites = getFavorites();

    const item = favorites[index];

    if (!item) return;

    if (action === "open") {
        selectFarmLocation(item);

        initMap();

        showSection("mapSection");

        map?.flyTo([item.lat, item.lon], 15);

        refreshWeather();
    }

    if (action === "remove") {
        favorites.splice(index, 1);

        writeStorage(
            CONFIG.favoriteStorage,
            JSON.stringify(favorites)
        );

        renderFavorites();
    }
});


/* =====================================================
   31. LOAD WEATHER FOR SELECTED LOCATION
===================================================== */

async function refreshWeather() {
    if (!selectedLocation) {
        setText(
            "weatherStatus",
            "Please select a farm location first."
        );

        return;
    }

    if (!apiKey) {
        setText(
            "weatherStatus",
            "Add your OpenWeatherMap API key to load weather."
        );

        openSettings();

        return;
    }

    if (isLoadingWeather) return;

    isLoadingWeather = true;

    const refreshButton = getElement("refreshWeather");

    const forecastRefreshButton = getElement("refreshForecast");

    if (refreshButton) {
        refreshButton.disabled = true;

        refreshButton.textContent = "Loading...";
    }

    if (forecastRefreshButton) {
        forecastRefreshButton.disabled = true;
    }

    setText(
        "weatherStatus",
        "Loading current weather and forecast..."
    );

    const locationAtStart = {
        ...selectedLocation
    };

    try {
        const results = await Promise.allSettled([
            fetchCurrentWeather(
                locationAtStart.lat,
                locationAtStart.lon
            ),

            fetchForecastData(
                locationAtStart.lat,
                locationAtStart.lon
            )
        ]);

        /*
           Stop updating if the user selected
           another location while the request
           was still running.
        */

        if (
            !selectedLocation ||
            selectedLocation.lat !== locationAtStart.lat ||
            selectedLocation.lon !== locationAtStart.lon
        ) {
            return;
        }

        const currentResult = results[0];

        const forecastResult = results[1];


        /* Current weather */

        if (currentResult.status === "fulfilled") {
            currentWeather = currentResult.value;

            updateWeatherDashboard(currentWeather);

            if (map && selectedMarker) {
                selectedMarker.setPopupContent(`
                    <strong>${escapeHTML(selectedLocation.name)}</strong>
                    <br>
                    ${formatNumber(currentWeather.main.temp, 1)}°C
                    <br>
                    ${escapeHTML(
                        currentWeather.weather?.[0]?.description || ""
                    )}
                `);
            }

        } else {
            throw currentResult.reason;
        }


        /* Five-day forecast */

        if (forecastResult.status === "fulfilled") {
            forecastData = forecastResult.value;

            renderForecast(forecastData);

        } else {
            console.warn(
                "Forecast unavailable:",
                forecastResult.reason
            );

            setText(
                "forecastSubtitle",
                "Current weather loaded, but forecast data could not be retrieved."
            );
        }

    } catch (error) {
        console.error("Weather refresh error:", error);

        setText(
            "weatherStatus",
            error.message || "Weather could not be loaded."
        );

        getElement("weatherStatus")?.classList.add("error");

    } finally {
        isLoadingWeather = false;

        if (refreshButton) {
            refreshButton.disabled = false;

            refreshButton.textContent = "↻ Refresh";
        }

        if (forecastRefreshButton) {
            forecastRefreshButton.disabled = false;
        }
    }
}


/* Dashboard refresh */

getElement("refreshWeather")?.addEventListener(
    "click",
    refreshWeather
);


/* Forecast refresh */

getElement("refreshForecast")?.addEventListener(
    "click",
    refreshWeather
);


/* =====================================================
   32. RESTORE SAVED LOCATION
===================================================== */

function restoreSelectedLocation() {
    const saved = readJSON(
        CONFIG.selectedStorage,
        null
    );

    if (
        saved &&
        typeof saved.name === "string" &&
        Number.isFinite(Number(saved.lat)) &&
        Number.isFinite(Number(saved.lon))
    ) {
        selectedLocation = {
            name: saved.name,

            address: saved.address || saved.name,

            lat: Number(saved.lat),

            lon: Number(saved.lon)
        };

    } else {
        selectedLocation = {
            name: "Davao City",

            address: "Davao City, Philippines",

            lat: 7.1907,

            lon: 125.4553
        };
    }

    setText(
        "selectedLocationName",
        selectedLocation.name
    );

    setText(
        "selectedLocationAddress",
        selectedLocation.address
    );

    setText(
        "currentLocationName",
        `Selected location: ${selectedLocation.name}`
    );

    const saveButton = getElement("saveFavorite");

    if (saveButton) {
        saveButton.disabled = false;
    }

    const analyzeButton = getElement("analyzeSelected");

    if (analyzeButton) {
        analyzeButton.disabled = false;
    }
}


/* =====================================================
   33. INITIALIZE DATE AND SYSTEM
===================================================== */

function initializeDate() {
    setText(
        "todayDate",
        new Date().toLocaleDateString("en-PH", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric"
        })
    );
}


function initializeSystem() {
    initializeDate();

    restoreSelectedLocation();

    renderFavorites();

    renderHistory();

    applyTheme(
        readStorage(CONFIG.themeStorage, "light")
    );

    if (!apiKey) {
        setText(
            "weatherStatus",
            "Add your OpenWeatherMap API key to activate live weather."
        );

    } else {
        refreshWeather();
    }
}


/* =====================================================
   34. AUTOMATIC WEATHER REFRESH
===================================================== */

window.setInterval(() => {
    if (
        document.visibilityState === "visible" &&
        apiKey &&
        selectedLocation &&
        !isLoadingWeather
    ) {
        refreshWeather();
    }
}, CONFIG.refreshInterval);


document.addEventListener("visibilitychange", () => {
    if (
        document.visibilityState === "visible" &&
        apiKey &&
        selectedLocation &&
        !isLoadingWeather
    ) {
        refreshWeather();
    }
});


/* =====================================================
   35. START APPLICATION
===================================================== */

document.addEventListener("DOMContentLoaded", () => {
    initializeSystem();
});


/* =====================================================
   END OF BILADTRACK SCRIPT
===================================================== */
// Updated BiladTrack project