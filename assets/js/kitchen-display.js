/* =========================================================
PAPPRITO ERP
KITCHEN DISPLAY SYSTEM
Dynamic ERP-Compatible Version
========================================================= */

(function () {

"use strict";


/* =====================================================
   PREVENT DUPLICATE INITIALIZATION
====================================================== */

if (window.PAPPRITO_KDS_LOADED) {
    return;
}

window.PAPPRITO_KDS_LOADED = true;


/* =====================================================
   CONFIGURATION
====================================================== */

const KDS_ORDERS_PATH = "orders";

const ACTIVE_STATUSES = [
    "New",
    "Confirmed",
    "Preparing",
    "Ready"
];


/* =====================================================
   STATE
====================================================== */

let kitchenOrders = [];

let filteredKitchenOrders = [];

let selectedStatus = "all";

let selectedOrderType = "all";

let ordersListener = null;

let soundEnabled = true;

let previousOrderIds = new Set();

let firstLoad = true;

let clockInterval = null;

let elapsedInterval = null;

let alertTimeout = null;


/* =====================================================
   INITIALIZE
====================================================== */

function initializeKitchenDisplay() {

    const grid =
        document.getElementById(
            "kdsOrdersGrid"
        );


    /*
     * If Kitchen page is not currently inside
     * the ERP content area, do not initialize.
     */

    if (!grid) {
        return;
    }


    cleanupIntervals();

    bindEvents();

    updateClock();

    clockInterval =
        setInterval(
            updateClock,
            1000
        );


    updateElapsedTimers();

    elapsedInterval =
        setInterval(
            updateElapsedTimers,
            1000
        );


    loadOrders();

}


/* =====================================================
   FIREBASE DATABASE
====================================================== */

function getDatabase() {

    if (
        typeof window.db !== "undefined" &&
        window.db &&
        typeof window.db.ref === "function"
    ) {

        return window.db;

    }


    if (
        typeof db !== "undefined" &&
        db &&
        typeof db.ref === "function"
    ) {

        return db;

    }


    throw new Error(
        "Firebase database is not available."
    );

}


/* =====================================================
   BIND EVENTS
====================================================== */

function bindEvents() {

    const statusTabs =
        document.querySelectorAll(
            ".kds-status-tab"
        );


    statusTabs.forEach(
        function (button) {

            /*
             * Prevent duplicate listeners
             */

            if (
                button.dataset.kdsBound ===
                "true"
            ) {
                return;
            }


            button.dataset.kdsBound =
                "true";


            button.addEventListener(
                "click",
                function () {

                    statusTabs.forEach(
                        function (tab) {

                            tab.classList.remove(
                                "active"
                            );

                        }
                    );


                    button.classList.add(
                        "active"
                    );


                    selectedStatus =
                        button.dataset.status ||
                        "all";


                    applyFilters();

                }
            );

        }
    );


    const typeFilter =
        document.getElementById(
            "kdsTypeFilter"
        );


    if (
        typeFilter &&
        typeFilter.dataset.kdsBound !==
        "true"
    ) {

        typeFilter.dataset.kdsBound =
            "true";


        typeFilter.addEventListener(
            "change",
            function () {

                selectedOrderType =
                    typeFilter.value ||
                    "all";


                applyFilters();

            }
        );

    }


    const refreshButton =
        document.getElementById(
            "btnRefreshKDS"
        );


    if (
        refreshButton &&
        refreshButton.dataset.kdsBound !==
        "true"
    ) {

        refreshButton.dataset.kdsBound =
            "true";


        refreshButton.addEventListener(
            "click",
            refreshOrders
        );

    }


    const soundButton =
        document.getElementById(
            "btnKitchenSound"
        );


    if (
        soundButton &&
        soundButton.dataset.kdsBound !==
        "true"
    ) {

        soundButton.dataset.kdsBound =
            "true";


        soundButton.addEventListener(
            "click",
            toggleSound
        );

    }


    const fullscreenButton =
        document.getElementById(
            "btnFullscreenKDS"
        );


    if (
        fullscreenButton &&
        fullscreenButton.dataset.kdsBound !==
        "true"
    ) {

        fullscreenButton.dataset.kdsBound =
            "true";


        fullscreenButton.addEventListener(
            "click",
            toggleFullscreen
        );

    }

}


/* =====================================================
   LOAD ORDERS
====================================================== */

function loadOrders() {

    try {

        const database =
            getDatabase();


        removeFirebaseListener();


        ordersListener =
            function (snapshot) {

                processOrders(
                    snapshot
                );

            };


        database
            .ref(KDS_ORDERS_PATH)
            .on(
                "value",
                ordersListener,
                function (error) {

                    console.error(
                        "KDS Firebase Error:",
                        error
                    );


                    showAlert(
                        "Unable to load kitchen orders: " +
                        error.message,
                        "error"
                    );


                    renderEmpty(
                        "Unable to load kitchen orders."
                    );

                }
            );

    } catch (error) {

        console.error(
            "KDS Firebase Error:",
            error
        );


        showAlert(
            error.message,
            "error"
        );

    }

}


/* =====================================================
   PROCESS ORDERS
====================================================== */

function processOrders(snapshot) {

    const orders = [];

    const currentIds =
        new Set();


    snapshot.forEach(
        function (child) {

            const raw =
                child.val() || {};


            const order =
                normalizeOrder(
                    raw,
                    child.key
                );


            if (!order) {
                return;
            }


            if (
                ACTIVE_STATUSES.includes(
                    order.status
                )
            ) {

                orders.push(order);

                currentIds.add(
                    order.firebaseKey
                );

            }

        }
    );


    orders.sort(
        function (a, b) {

            return (
                getTimestamp(b) -
                getTimestamp(a)
            );

        }
    );


    /*
     * Detect newly arrived orders.
     */

    if (!firstLoad) {

        let hasNewOrder = false;


        orders.forEach(
            function (order) {

                if (
                    !previousOrderIds.has(
                        order.firebaseKey
                    )
                ) {

                    hasNewOrder = true;

                }

            }
        );


        if (
            hasNewOrder &&
            soundEnabled
        ) {

            playNotificationSound();

        }

    }


    kitchenOrders =
        orders;


    previousOrderIds =
        currentIds;


    firstLoad = false;


    updateStatistics();

    applyFilters();

}


/* =====================================================
   NORMALIZE ORDER
====================================================== */

function normalizeOrder(
    raw,
    firebaseKey
) {

    if (
        !raw ||
        typeof raw !== "object"
    ) {

        return null;

    }


    const status =
        normalizeStatus(
            raw.status ||
            raw.orderStatus ||
            "New"
        );


    const orderType =
        normalizeOrderType(
            raw.orderType ||
            raw.type ||
            "Takeout"
        );


    return {

        firebaseKey:
            firebaseKey,

        id:
            raw.id ||
            raw.orderId ||
            firebaseKey,

        orderId:
            raw.orderId ||
            raw.id ||
            firebaseKey,

        customerName:
            raw.customerName ||
            raw.customer ||
            "Walk-in Customer",

        mobile:
            raw.mobile ||
            raw.phone ||
            "",

        branch:
            raw.branch ||
            "",

        orderType:
            orderType,

        tableNumber:
            raw.tableNumber ||
            raw.table ||
            "",

        deliveryAddress:
            raw.deliveryAddress ||
            raw.address ||
            "",

        paymentMethod:
            raw.paymentMethod ||
            raw.payment ||
            "",

        notes:
            raw.notes ||
            raw.orderNotes ||
            raw.note ||
            "",

        items:
            normalizeItems(
                raw.items
            ),

        subtotal:
            Number(
                raw.subtotal
            ) || 0,

        deliveryFee:
            Number(
                raw.deliveryFee
            ) || 0,

        total:
            Number(
                raw.total
            ) || 0,

        status:
            status,

        source:
            raw.source ||
            "PAPPRITO",

        createdAt:
            raw.createdAt ||
            raw.timestamp ||
            Date.now(),

        timestamp:
            raw.timestamp ||
            raw.createdAt ||
            Date.now()

    };

}


/* =====================================================
   STATUS
====================================================== */

function normalizeStatus(value) {

    const status =
        String(value || "")
            .trim()
            .toLowerCase();


    if (
        status === "new" ||
        status === "pending"
    ) {

        return "New";

    }


    if (
        status === "confirmed" ||
        status === "confirm"
    ) {

        return "Confirmed";

    }


    if (
        status === "preparing" ||
        status === "prepare" ||
        status === "in preparation"
    ) {

        return "Preparing";

    }


    if (
        status === "ready"
    ) {

        return "Ready";

    }


    if (
        status === "completed"
    ) {

        return "Completed";

    }


    if (
        status === "cancelled" ||
        status === "canceled"
    ) {

        return "Cancelled";

    }


    return "New";

}


/* =====================================================
   ORDER TYPE
====================================================== */

function normalizeOrderType(value) {

    const type =
        String(value || "")
            .trim()
            .toLowerCase();


    if (
        type === "dine-in" ||
        type === "dine in" ||
        type === "dinein"
    ) {

        return "Dine-in";

    }


    if (
        type === "delivery" ||
        type === "deliver"
    ) {

        return "Delivery";

    }


    if (
        type === "online" ||
        type === "online order"
    ) {

        return "Online";

    }


    return "Takeout";

}


/* =====================================================
   NORMALIZE ITEMS
====================================================== */

function normalizeItems(items) {

    if (!items) {
        return [];
    }


    let list = [];


    if (Array.isArray(items)) {

        list = items;

    } else if (
        typeof items === "object"
    ) {

        list =
            Object.keys(items).map(
                function (key) {
                    return items[key];
                }
            );

    }


    return list
        .filter(
            function (item) {

                return (
                    item &&
                    typeof item === "object"
                );

            }
        )
        .map(
            function (item) {

                return {

                    id:
                        item.id ||
                        item.productId ||
                        "",

                    productId:
                        item.productId ||
                        item.id ||
                        "",

                    name:
                        item.name ||
                        item.productName ||
                        "Product",

                    description:
                        item.description ||
                        "",

                    quantity:
                        Math.max(
                            1,
                            Number(
                                item.quantity
                            ) || 1
                        ),

                    unitPrice:
                        Number(
                            item.unitPrice ??
                            item.price ??
                            item.sellingPrice ??
                            0
                        ) || 0,

                    price:
                        Number(
                            item.price ??
                            item.unitPrice ??
                            item.sellingPrice ??
                            0
                        ) || 0,

                    customization:
                        item.customization ||
                        "",

                    selectedDrink:
                        normalizeDrink(
                            item.selectedDrink
                        ),

                    selectedAddons:
                        normalizeAddons(
                            item.selectedAddons
                        )

                };

            }
        );

}


/* =====================================================
   DRINK
====================================================== */

function normalizeDrink(drink) {

    if (!drink) {
        return null;
    }


    if (
        typeof drink ===
        "string"
    ) {

        return {

            name: drink,

            price: 0

        };

    }


    return {

        name:
            drink.name ||
            drink.productName ||
            "Drink",

        price:
            Number(
                drink.price ||
                drink.unitPrice ||
                0
            ) || 0

    };

}


/* =====================================================
   ADD-ONS
====================================================== */

function normalizeAddons(addons) {

    if (!addons) {
        return [];
    }


    let list = [];


    if (Array.isArray(addons)) {

        list = addons;

    } else if (
        typeof addons === "object"
    ) {

        list =
            Object.keys(addons).map(
                function (key) {
                    return addons[key];
                }
            );

    }


    return list
        .filter(Boolean)
        .map(
            function (addon) {

                if (
                    typeof addon ===
                    "string"
                ) {

                    return {

                        name: addon,

                        price: 0

                    };

                }


                return {

                    name:
                        addon.name ||
                        addon.productName ||
                        "Add-on",

                    price:
                        Number(
                            addon.price ||
                            addon.unitPrice ||
                            0
                        ) || 0

                };

            }
        );

}


/* =====================================================
   FILTER
====================================================== */

function applyFilters() {

    filteredKitchenOrders =
        kitchenOrders.filter(
            function (order) {

                const statusMatch =
                    selectedStatus === "all" ||
                    order.status ===
                    selectedStatus;


                const typeMatch =
                    selectedOrderType === "all" ||
                    order.orderType ===
                    selectedOrderType;


                return (
                    statusMatch &&
                    typeMatch
                );

            }
        );


    renderOrders(
        filteredKitchenOrders
    );

}


/* =====================================================
   STATISTICS
====================================================== */

function updateStatistics() {

    let confirmed = 0;

    let preparing = 0;

    let ready = 0;


    kitchenOrders.forEach(
        function (order) {

            if (
                order.status ===
                "Confirmed"
            ) {

                confirmed++;

            }


            if (
                order.status ===
                "Preparing"
            ) {

                preparing++;

            }


            if (
                order.status ===
                "Ready"
            ) {

                ready++;

            }

        }
    );


    setText(
        "countAll",
        kitchenOrders.length
    );


    setText(
        "countConfirmed",
        confirmed
    );


    setText(
        "countPreparing",
        preparing
    );


    setText(
        "countReady",
        ready
    );

}


/* =====================================================
   RENDER ORDERS
====================================================== */

function renderOrders(orders) {

    const grid =
        document.getElementById(
            "kdsOrdersGrid"
        );


    if (!grid) {
        return;
    }


    if (!orders.length) {

        renderEmpty(
            getEmptyMessage()
        );

        return;

    }


    grid.innerHTML =
        orders
            .map(
                createOrderCard
            )
            .join("");


    bindCardButtons();

    updateElapsedTimers();

}


/* =====================================================
   ORDER CARD
====================================================== */

function createOrderCard(order) {

    const statusClass =
        order.status
            .toLowerCase()
            .replace(
                /\s+/g,
                "-"
            );


    return `
        <article
            class="kds-order-card status-${escapeHtml(
                statusClass
            )}"
            data-order-id="${escapeHtml(
                order.firebaseKey
            )}"
        >

            <div class="kds-order-header">

                <div class="kds-order-top">

                    <div class="kds-order-number">

                        <strong>
                            #${escapeHtml(
                                order.orderId
                            )}
                        </strong>

                        <span class="kds-order-time">
                            ${escapeHtml(
                                formatDateTime(
                                    getTimestamp(order)
                                )
                            )}
                        </span>

                    </div>


                    <span
                        class="kds-status-badge ${escapeHtml(
                            statusClass
                        )}"
                    >
                        ${escapeHtml(
                            order.status
                        )}
                    </span>

                </div>


                <div class="kds-customer-info">

                    <span
                        class="kds-info-chip customer"
                        title="${escapeHtml(
                            order.customerName
                        )}"
                    >
                        👤
                        ${escapeHtml(
                            order.customerName
                        )}
                    </span>


                    <span class="kds-info-chip order-type">

                        ${getOrderTypeIcon(
                            order.orderType
                        )}

                        ${escapeHtml(
                            order.orderType
                        )}

                    </span>


                    ${
                        order.tableNumber
                            ? `
                                <span class="kds-info-chip">
                                    Table
                                    ${escapeHtml(
                                        order.tableNumber
                                    )}
                                </span>
                            `
                            : ""
                    }

                </div>

            </div>


            <div class="kds-order-body">

                <div class="kds-items-title">
                    Order Items
                </div>


                <div class="kds-item-list">

                    ${
                        order.items.length
                            ? order.items
                                .map(
                                    createItemHtml
                                )
                                .join("")
                            : `
                                <div class="kds-item">
                                    <div class="kds-item-name">
                                        No item details
                                    </div>
                                </div>
                            `
                    }

                </div>


                ${
                    order.notes
                        ? `
                            <div class="kds-order-note">

                                <strong>
                                    Special Instructions
                                </strong>

                                ${escapeHtml(
                                    order.notes
                                )}

                            </div>
                        `
                        : ""
                }


                <div class="kds-elapsed">

                    <span>
                        Elapsed Time
                    </span>

                    <span
                        class="kds-elapsed-time"
                        data-created="${escapeHtml(
                            getTimestamp(order)
                        )}"
                    >
                        --
                    </span>

                </div>

            </div>


            <div class="kds-order-footer">

                ${getActionButton(order)}


                <button
                    type="button"
                    class="kds-action-btn cancel"
                    title="Cancel Order"
                    data-action="cancel"
                    data-order-id="${escapeHtml(
                        order.firebaseKey
                    )}"
                >
                    ✕
                </button>

            </div>

        </article>
    `;

}


/* =====================================================
   ITEM CARD
====================================================== */

function createItemHtml(item) {

    let customization = "";


    if (item.selectedDrink) {

        customization += `
            <div class="kds-customization-row">

                <strong>Drink:</strong>

                ${escapeHtml(
                    item.selectedDrink.name
                )}

            </div>
        `;

    }


    if (
        item.selectedAddons &&
        item.selectedAddons.length
    ) {

        customization += `
            <div class="kds-customization-row">

                <strong>Add-ons:</strong>

                ${item.selectedAddons
                    .map(
                        function (addon) {

                            return escapeHtml(
                                addon.name
                            );

                        }
                    )
                    .join(", ")}

            </div>
        `;

    }


    if (
        item.customization &&
        typeof item.customization ===
        "string"
    ) {

        customization += `
            <div class="kds-customization-row">

                <strong>Option:</strong>

                ${escapeHtml(
                    item.customization
                )}

            </div>
        `;

    }


    return `
        <div class="kds-item">

            <div class="kds-item-main">

                <div class="kds-item-qty">
                    ${escapeHtml(
                        item.quantity
                    )}
                </div>


                <div class="kds-item-content">

                    <div class="kds-item-name">
                        ${escapeHtml(
                            item.name
                        )}
                    </div>


                    ${
                        item.description
                            ? `
                                <div class="kds-item-description">
                                    ${escapeHtml(
                                        item.description
                                    )}
                                </div>
                            `
                            : ""
                    }

                </div>

            </div>


            ${
                customization
                    ? `
                        <div class="kds-customization">
                            ${customization}
                        </div>
                    `
                    : ""
            }

        </div>
    `;

}


/* =====================================================
   ACTION BUTTON
====================================================== */

function getActionButton(order) {

    if (
        order.status ===
        "New"
    ) {

        return `
            <button
                type="button"
                class="kds-action-btn prepare"
                data-action="confirm"
                data-order-id="${escapeHtml(
                    order.firebaseKey
                )}"
            >
                Confirm Order
            </button>
        `;

    }


    if (
        order.status ===
        "Confirmed"
    ) {

        return `
            <button
                type="button"
                class="kds-action-btn prepare"
                data-action="prepare"
                data-order-id="${escapeHtml(
                    order.firebaseKey
                )}"
            >
                Start Preparing
            </button>
        `;

    }


    if (
        order.status ===
        "Preparing"
    ) {

        return `
            <button
                type="button"
                class="kds-action-btn ready"
                data-action="ready"
                data-order-id="${escapeHtml(
                    order.firebaseKey
                )}"
            >
                Mark Ready
            </button>
        `;

    }


    if (
        order.status ===
        "Ready"
    ) {

        return `
            <button
                type="button"
                class="kds-action-btn complete"
                data-action="complete"
                data-order-id="${escapeHtml(
                    order.firebaseKey
                )}"
            >
                Complete Order
            </button>
        `;

    }


    return "";

}


/* =====================================================
   BIND CARD BUTTONS
====================================================== */

function bindCardButtons() {

    const buttons =
        document.querySelectorAll(
            ".kds-action-btn"
        );


    buttons.forEach(
        function (button) {

            button.addEventListener(
                "click",
                function () {

                    const action =
                        button.dataset.action;


                    const orderId =
                        button.dataset.orderId;


                    if (
                        !action ||
                        !orderId
                    ) {

                        return;

                    }


                    if (
                        action ===
                        "cancel"
                    ) {

                        cancelOrder(
                            orderId
                        );

                        return;

                    }


                    if (
                        action ===
                        "confirm"
                    ) {

                        updateOrderStatus(
                            orderId,
                            "Confirmed"
                        );

                        return;

                    }


                    if (
                        action ===
                        "prepare"
                    ) {

                        updateOrderStatus(
                            orderId,
                            "Preparing"
                        );

                        return;

                    }


                    if (
                        action ===
                        "ready"
                    ) {

                        updateOrderStatus(
                            orderId,
                            "Ready"
                        );

                        return;

                    }


                    if (
                        action ===
                        "complete"
                    ) {

                        updateOrderStatus(
                            orderId,
                            "Completed"
                        );

                    }

                }
            );

        }
    );

}


/* =====================================================
   UPDATE STATUS
====================================================== */

async function updateOrderStatus(
    firebaseKey,
    newStatus
) {

    try {

        const database =
            getDatabase();


        await database
            .ref(
                `${KDS_ORDERS_PATH}/${firebaseKey}`
            )
            .update({

                status:
                    newStatus,

                orderStatus:
                    newStatus,

                updatedAt:
                    Date.now()

            });


        showAlert(
            `Order updated to ${newStatus}.`,
            "success"
        );

    } catch (error) {

        console.error(
            "Status update failed:",
            error
        );


        showAlert(
            "Unable to update order: " +
            error.message,
            "error"
        );

    }

}


/* =====================================================
   CANCEL ORDER
====================================================== */

async function cancelOrder(
    firebaseKey
) {

    const order =
        kitchenOrders.find(
            function (item) {

                return (
                    item.firebaseKey ===
                    firebaseKey
                );

            }
        );


    if (!order) {
        return;
    }


    const confirmed =
        window.confirm(
            "Cancel order #" +
            order.orderId +
            "?"
        );


    if (!confirmed) {
        return;
    }


    await updateOrderStatus(
        firebaseKey,
        "Cancelled"
    );

}


/* =====================================================
   REFRESH
====================================================== */

async function refreshOrders() {

    try {

        const database =
            getDatabase();


        const snapshot =
            await database
                .ref(
                    KDS_ORDERS_PATH
                )
                .once("value");


        /*
         * Do not trigger new-order sound
         * during manual refresh.
         */

        const oldFirstLoad =
            firstLoad;


        processOrders(
            snapshot
        );


        firstLoad =
            oldFirstLoad;


        showAlert(
            "Kitchen orders refreshed.",
            "success"
        );

    } catch (error) {

        console.error(
            "Refresh failed:",
            error
        );


        showAlert(
            "Refresh failed: " +
            error.message,
            "error"
        );

    }

}


/* =====================================================
   SOUND
====================================================== */

function toggleSound() {

    soundEnabled =
        !soundEnabled;


    const button =
        document.getElementById(
            "btnKitchenSound"
        );


    if (button) {

        button.classList.toggle(
            "muted",
            !soundEnabled
        );


        button.textContent =
            soundEnabled
                ? "🔔"
                : "🔕";

    }


    if (soundEnabled) {

        playNotificationSound();

    }

}


function playNotificationSound() {

    const audio =
        document.getElementById(
            "kdsNotificationSound"
        );


    if (!audio) {
        return;
    }


    try {

        audio.currentTime = 0;


        const promise =
            audio.play();


        if (
            promise &&
            typeof promise.catch ===
            "function"
        ) {

            promise.catch(
                function () {
                    /*
                     Browser may block
                     automatic playback.
                    */
                }
            );

        }

    } catch (error) {

        console.warn(
            "Sound unavailable:",
            error
        );

    }

}


/* =====================================================
   CLOCK
====================================================== */

function updateClock() {

    const clock =
        document.getElementById(
            "kdsClock"
        );


    if (!clock) {
        return;
    }


    const now =
        new Date();


    clock.textContent =
        now.toLocaleTimeString(
            "en-US",
            {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: true
            }
        );

}


/* =====================================================
   ELAPSED TIME
====================================================== */

function updateElapsedTimers() {

    const elements =
        document.querySelectorAll(
            ".kds-elapsed-time"
        );


    elements.forEach(
        function (element) {

            const timestamp =
                Number(
                    element.dataset.created
                );


            if (!timestamp) {
                return;
            }


            element.textContent =
                formatElapsed(
                    timestamp
                );


            const seconds =
                Math.floor(
                    (
                        Date.now() -
                        timestamp
                    ) / 1000
                );


            element.classList.remove(
                "warning",
                "danger"
            );


            if (
                seconds >=
                30 * 60
            ) {

                element.classList.add(
                    "danger"
                );

            } else if (
                seconds >=
                15 * 60
            ) {

                element.classList.add(
                    "warning"
                );

            }

        }
    );

}


function formatElapsed(timestamp) {

    const difference =
        Math.max(
            0,
            Date.now() -
            Number(timestamp)
        );


    const totalSeconds =
        Math.floor(
            difference / 1000
        );


    const hours =
        Math.floor(
            totalSeconds / 3600
        );


    const minutes =
        Math.floor(
            (
                totalSeconds % 3600
            ) / 60
        );


    const seconds =
        totalSeconds % 60;


    if (hours > 0) {

        return (
            hours +
            "h " +
            String(minutes)
                .padStart(2, "0") +
            "m"
        );

    }


    return (
        String(minutes)
            .padStart(2, "0") +
        ":" +
        String(seconds)
            .padStart(2, "0")
    );

}


/* =====================================================
   TIMESTAMP
====================================================== */

function getTimestamp(order) {

    const value =
        order.createdAt ||
        order.timestamp;


    if (
        typeof value ===
        "object" &&
        value !== null &&
        typeof value.toMillis ===
        "function"
    ) {

        return value.toMillis();

    }


    if (
        typeof value ===
        "string"
    ) {

        const parsed =
            Date.parse(value);


        if (
            !Number.isNaN(parsed)
        ) {

            return parsed;

        }

    }


    const numeric =
        Number(value);


    if (
        Number.isFinite(
            numeric
        ) &&
        numeric > 0
    ) {

        return numeric;

    }


    return Date.now();

}


/* =====================================================
   DATE
====================================================== */

function formatDateTime(timestamp) {

    return new Date(
        Number(timestamp)
    ).toLocaleString(
        "en-US",
        {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        }
    );

}


/* =====================================================
   ORDER TYPE ICON
====================================================== */

function getOrderTypeIcon(type) {

    switch (type) {

        case "Dine-in":
            return "🍽️";

        case "Delivery":
            return "🛵";

        case "Online":
            return "🌐";

        default:
            return "🥡";

    }

}


/* =====================================================
   EMPTY STATE
====================================================== */

function getEmptyMessage() {

    if (
        selectedStatus !==
        "all"
    ) {

        return (
            "No " +
            selectedStatus.toLowerCase() +
            " orders at the moment."
        );

    }


    if (
        selectedOrderType !==
        "all"
    ) {

        return (
            "No " +
            selectedOrderType +
            " orders at the moment."
        );

    }


    return "No active kitchen orders.";

}


function renderEmpty(message) {

    const grid =
        document.getElementById(
            "kdsOrdersGrid"
        );


    if (!grid) {
        return;
    }


    grid.innerHTML = `
        <div class="kds-empty-state">

            <div class="kds-empty-icon">
                🍳
            </div>

            <h2>
                Kitchen is Clear
            </h2>

            <p>
                ${escapeHtml(message)}
            </p>

        </div>
    `;

}


/* =====================================================
   ALERT
====================================================== */

function showAlert(
    message,
    type
) {

    const alert =
        document.getElementById(
            "kdsAlert"
        );


    if (!alert) {
        return;
    }


    clearTimeout(
        alertTimeout
    );


    alert.hidden = false;


    alert.className =
        "kds-alert " +
        (type || "");


    alert.textContent =
        message;


    alertTimeout =
        setTimeout(
            function () {

                if (alert) {
                    alert.hidden = true;
                }

            },
            3500
        );

}


/* =====================================================
   FULLSCREEN
====================================================== */

async function toggleFullscreen() {

    try {

        if (
            !document.fullscreenElement
        ) {

            await document
                .documentElement
                .requestFullscreen();

        } else {

            await document
                .exitFullscreen();

        }

    } catch (error) {

        console.warn(
            "Fullscreen unavailable:",
            error
        );

    }


    updateFullscreenButton();

}


function updateFullscreenButton() {

    const button =
        document.getElementById(
            "btnFullscreenKDS"
        );


    if (!button) {
        return;
    }


    if (
        document.fullscreenElement
    ) {

        button.innerHTML =
            "<span>⛶</span> Exit Fullscreen";

    } else {

        button.innerHTML =
            "<span>⛶</span> Fullscreen";

    }

}


/* =====================================================
   CLEANUP
====================================================== */

function removeFirebaseListener() {

    try {

        if (
            ordersListener &&
            typeof db !==
            "undefined" &&
            db &&
            typeof db.ref ===
            "function"
        ) {

            db.ref(
                KDS_ORDERS_PATH
            ).off(
                "value",
                ordersListener
            );

        }

    } catch (error) {

        console.warn(
            "Unable to remove Firebase listener:",
            error
        );

    }


    ordersListener = null;

}


function cleanupIntervals() {

    if (clockInterval) {

        clearInterval(
            clockInterval
        );

        clockInterval = null;

    }


    if (elapsedInterval) {

        clearInterval(
            elapsedInterval
        );

        elapsedInterval = null;

    }

}


function destroyKitchenDisplay() {

    removeFirebaseListener();

    cleanupIntervals();

    kitchenOrders = [];

    filteredKitchenOrders = [];

    firstLoad = true;

    window.PAPPRITO_KDS_LOADED =
        false;

}


/* =====================================================
   HELPERS
====================================================== */

function setText(
    id,
    value
) {

    const element =
        document.getElementById(id);


    if (element) {

        element.textContent =
            String(value);

    }

}


function escapeHtml(value) {

    if (
        value === null ||
        value === undefined
    ) {

        return "";

    }


    return String(value)
        .replace(
            /&/g,
            "&amp;"
        )
        .replace(
            /</g,
            "&lt;"
        )
        .replace(
            />/g,
            "&gt;"
        )
        .replace(
            /"/g,
            "&quot;"
        )
        .replace(
            /'/g,
            "&#039;"
        );

}


/* =====================================================
   GLOBAL API
====================================================== */

window.PAPPRITO_KITCHEN_DISPLAY = {

    initialize:
        initializeKitchenDisplay,

    refresh:
        refreshOrders,

    updateStatus:
        updateOrderStatus,

    cancel:
        cancelOrder,

    toggleSound:
        toggleSound,

    toggleFullscreen:
        toggleFullscreen,

    destroy:
        destroyKitchenDisplay,

    getOrders:
        function () {
            return kitchenOrders;
        },

    getFilteredOrders:
        function () {
            return filteredKitchenOrders;
        }

};


window.initializeKitchenDisplay =
    initializeKitchenDisplay;


window.refreshKitchenOrders =
    refreshOrders;


window.updateKitchenOrderStatus =
    updateOrderStatus;


window.cancelKitchenOrder =
    cancelOrder;


window.destroyKitchenDisplay =
    destroyKitchenDisplay;


/* =====================================================
   IMPORTANT FOR ERP DYNAMIC LOADER
====================================================== */

/*
 * The page may already be loaded before this JS file
 * is inserted. Therefore initialize immediately.
 */

initializeKitchenDisplay();

})();
