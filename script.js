let map;
let userLocation = { lat: 17.3850, lng: 78.4867 }; // default: Hyderabad
let restaurants = [];
let markers = [];
let visibleCount = 50;
let favorites = JSON.parse(localStorage.getItem("favorites") || "[]");

const FOOD_IMAGES = {
    biryani: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=400",
    pizza: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=400",
    burger: "https://images.unsplash.com/photo-1550547660-d9450f859349?w=400",
    coffee: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400",
    cafe: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=400",
    indian: "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400",
    chinese: "https://images.unsplash.com/photo-1563245372-f21724e3856d?w=400",
    ice_cream: "https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=400",
    default: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=400"
};

/* ---------- SAFETY ---------- */
function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

/* ---------- MAP ---------- */
function initMap() {
    map = L.map("map").setView([userLocation.lat, userLocation.lng], 14);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    if (!navigator.geolocation) {
        setStatus("Geolocation not supported. Showing Hyderabad.");
        loadRestaurants();
        return;
    }

    navigator.geolocation.getCurrentPosition(
        pos => {
            userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            map.setView([userLocation.lat, userLocation.lng], 15);
            L.marker([userLocation.lat, userLocation.lng])
                .addTo(map)
                .bindPopup("📍 You are here")
                .openPopup();
            loadRestaurants();
        },
        () => {
            setStatus("Location denied. Showing restaurants around Hyderabad.");
            loadRestaurants();
        },
        { timeout: 10000 }
    );
}

function setStatus(msg) {
    const el = document.getElementById("status");
    if (el) el.textContent = msg;
}

/* ---------- REAL RESTAURANTS (OpenStreetMap / Overpass) ---------- */
const OVERPASS_SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter"
];

async function fetchOverpass(radius) {
    const query = `
        [out:json][timeout:25];
        node["amenity"~"restaurant|fast_food|cafe"]["name"](around:${radius},${userLocation.lat},${userLocation.lng});
        out body 200;`;

    let lastErr;
    for (const url of OVERPASS_SERVERS) {
        try {
            const res = await fetch(url, {
                method: "POST",
                body: "data=" + encodeURIComponent(query)
            });
            if (!res.ok) throw new Error("Overpass error " + res.status);
            return await res.json();
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr;
}

async function loadRestaurants() {
    setStatus("Finding restaurants near you...");

    try {
        // widen the search until at least 50 places are found
        let data, radius;
        for (radius of [2000, 4000, 8000]) {
            data = await fetchOverpass(radius);
            if (data.elements.length >= 50) break;
        }

        restaurants = data.elements.map(e => {
            const t = e.tags || {};
            const cuisine = (t.cuisine || "").replace(/_/g, " ").replace(/;/g, ", ");
            const address = [t["addr:housenumber"], t["addr:street"], t["addr:suburb"] || t["addr:city"]]
                .filter(Boolean).join(", ");
            return {
                name: t.name,
                lat: e.lat,
                lng: e.lon,
                type: t.amenity,
                cuisine: cuisine,
                address: address || "Nearby",
                distance: distanceKm(userLocation.lat, userLocation.lng, e.lat, e.lon),
                image: pickImage(t.name, t.cuisine, t.amenity)
            };
        }).sort((a, b) => a.distance - b.distance);

        if (restaurants.length === 0) throw new Error("No results");
        setStatus(`Found ${restaurants.length} places within ${radius / 1000} km, closest first (data: OpenStreetMap)`);
    } catch (err) {
        console.warn(err);
        setStatus("Could not load live data. Showing sample restaurants.");
        restaurants = sampleRestaurants();
    }

    visibleCount = 50;
    render();
}

function sampleRestaurants() {
    return [
        { name: "Paradise Biryani", cuisine: "biryani", address: "Secunderabad", lat: 17.4416, lng: 78.4983, type: "restaurant" },
        { name: "Domino's Pizza", cuisine: "pizza", address: "Nearby", lat: 17.3900, lng: 78.4800, type: "fast_food" },
        { name: "KFC", cuisine: "burger", address: "City Center", lat: 17.3800, lng: 78.4900, type: "fast_food" },
        { name: "Starbucks", cuisine: "coffee", address: "City Center", lat: 17.3870, lng: 78.4890, type: "cafe" },
        { name: "Barbeque Nation", cuisine: "bbq", address: "City Mall", lat: 17.3820, lng: 78.4700, type: "restaurant" }
    ].map(r => ({
        ...r,
        distance: distanceKm(userLocation.lat, userLocation.lng, r.lat, r.lng),
        image: pickImage(r.name, r.cuisine, r.type)
    }));
}

function pickImage(name = "", cuisine = "", type = "") {
    const s = (name + " " + cuisine).toLowerCase();
    if (s.includes("biryani")) return FOOD_IMAGES.biryani;
    if (s.includes("pizza")) return FOOD_IMAGES.pizza;
    if (s.includes("burger") || s.includes("kfc") || s.includes("mcdonald")) return FOOD_IMAGES.burger;
    if (s.includes("coffee") || s.includes("starbucks")) return FOOD_IMAGES.coffee;
    if (s.includes("ice")) return FOOD_IMAGES.ice_cream;
    if (s.includes("chinese") || s.includes("noodle")) return FOOD_IMAGES.chinese;
    if (s.includes("indian") || s.includes("dosa") || s.includes("tiffin")) return FOOD_IMAGES.indian;
    if (type === "cafe") return FOOD_IMAGES.cafe;
    return FOOD_IMAGES.default;
}

function distanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ---------- RENDER ---------- */
function getFiltered() {
    const q = document.getElementById("searchInput").value.toLowerCase().trim();
    if (!q) return restaurants;
    return restaurants.filter(r =>
        (r.name + " " + r.cuisine + " " + r.address + " " + r.type).toLowerCase().includes(q)
    );
}

function render() {
    const filtered = getFiltered();
    const shown = filtered.slice(0, visibleCount);

    document.getElementById("list").innerHTML = shown.map(r => {
        const idx = restaurants.indexOf(r);
        const isFav = favorites.includes(r.name);
        return `
        <div class="card" onclick="focusOnMap(${idx})">
            <img loading="lazy" src="${esc(r.image)}" alt="${esc(r.name)}"
                 onerror="this.onerror=null;this.src='${FOOD_IMAGES.default}'">
            <span class="fav" onclick="event.stopPropagation(); toggleFavorite(${idx})">${isFav ? "❤️" : "🤍"}</span>
            <div class="card-content">
                <h3>${esc(r.name)}</h3>
                <p>📏 ${r.distance.toFixed(1)} km away</p>
                <p>📍 ${esc(r.address)}</p>
                ${r.cuisine ? `<p><b>Cuisine:</b> ${esc(r.cuisine)}</p>` : ""}
                <button class="dir" onclick="event.stopPropagation(); openDirections(${idx})">Directions</button>
                <button class="zomato" onclick="event.stopPropagation(); openZomato(${idx})">Zomato</button>
                <button class="swiggy" onclick="event.stopPropagation(); openSwiggy(${idx})">Swiggy</button>
            </div>
        </div>`;
    }).join("");

    document.getElementById("loadMoreWrap").innerHTML =
        filtered.length > visibleCount ? `<button onclick="loadMore()">Load More</button>` : "";

    drawMarkers(shown);
    showFavorites();
}

function drawMarkers(list) {
    markers.forEach(m => map.removeLayer(m));
    markers = list.map(r =>
        L.marker([r.lat, r.lng]).addTo(map)
            .bindPopup(`<b>${esc(r.name)}</b><br>${esc(r.cuisine || r.type || "")}`)
    );
}

function focusOnMap(i) {
    const r = restaurants[i];
    map.setView([r.lat, r.lng], 17);
    const m = markers.find(mk => mk.getLatLng().lat === r.lat && mk.getLatLng().lng === r.lng);
    if (m) m.openPopup();
    document.getElementById("map").scrollIntoView({ behavior: "smooth" });
}

function loadMore() {
    visibleCount += 25;
    render();
}

function searchRestaurants() {
    visibleCount = 50;
    render();
}

/* ---------- ACTIONS ---------- */
function openDirections(i) {
    const r = restaurants[i];
    window.open(`https://www.openstreetmap.org/directions?from=${userLocation.lat},${userLocation.lng}&to=${r.lat},${r.lng}`, "_blank");
}
function openZomato(i) {
    window.open(`https://www.zomato.com/search?q=${encodeURIComponent(restaurants[i].name)}`, "_blank");
}
function openSwiggy(i) {
    window.open(`https://www.swiggy.com/search?query=${encodeURIComponent(restaurants[i].name)}`, "_blank");
}

/* ---------- FAVORITES ---------- */
function toggleFavorite(i) {
    const name = restaurants[i].name;
    favorites = favorites.includes(name) ? favorites.filter(f => f !== name) : [...favorites, name];
    localStorage.setItem("favorites", JSON.stringify(favorites));
    render();
}
function showFavorites() {
    const el = document.getElementById("favorites");
    if (!el) return;
    el.textContent = favorites.length ? "❤️ Favorites: " + favorites.join(", ") : "";
}

/* ---------- DARK MODE ---------- */
function toggleDark() {
    document.body.classList.toggle("dark");
}

/* ---------- CHATBOT ---------- */
function toggleChat() {
    const box = document.getElementById("chatBox");
    box.style.display = box.style.display === "flex" ? "none" : "flex";
}
function handleChat(e) {
    if (e.key === "Enter") sendMessage();
}
function sendMessage() {
    const input = document.getElementById("chatInput");
    const msg = input.value.trim();
    if (!msg) return;
    addMessage("You", msg);
    input.value = "";
    setTimeout(() => addMessage("Bot", getBotReply(msg)), 400);
}
function addMessage(sender, text) {
    const box = document.getElementById("chatMessages");
    const div = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = sender + ": ";
    div.appendChild(b);
    div.appendChild(document.createTextNode(text));
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}
function getBotReply(msg) {
    msg = msg.toLowerCase();
    const has = w => msg.includes(w);
    const top = restaurants.slice(0, 3).map(r => r.name).join(", ");

    if (/\b(hi|hello|hey)\b/.test(msg)) return "👋 Hello Foodie! What are you craving today?";
    if (has("biryani")) return "🔥 Try searching 'biryani' in the search box above!";
    if (has("pizza")) return "🍕 Search 'pizza' to see pizza places near you!";
    if (has("burger")) return "🍔 Search 'burger' or 'fast food' above!";
    if (has("cheap") || has("budget")) return "💰 Try local tiffin centres and fast-food places — tasty & affordable!";
    if (has("near") || has("closest")) return top ? `📍 Closest to you: ${top}` : "📍 Allow location access to see nearby places.";
    if (has("location")) return "📍 I use your browser location and OpenStreetMap to find nearby restaurants!";
    if (has("dessert") || has("sweet") || has("coffee")) return "🍰 Search 'cafe' or 'ice cream' above!";
    return "🤖 Try asking about biryani, pizza, burgers, or what's nearest to you 👆";
}

/* ---------- THANK NOTE ---------- */
window.addEventListener("load", () => {
    initMap();
    const note = document.getElementById("thankNote");
    if (note) {
        setTimeout(() => note.classList.add("show"), 1000);
        setTimeout(() => note.classList.remove("show"), 6000);
    }
});
