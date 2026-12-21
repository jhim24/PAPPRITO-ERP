/* =========================================================
PAPPRITO KITCHEN DISPLAY SYSTEM
Firebase Realtime Kitchen Orders
========================================================= */

(function () {

"use strict";


/* =====================================================
   CONFIGURATION
====================================================== */

const KDS_ORDERS_PATH = "orders";

const KDS_ACTIVE_STATUSES = [
    "New",
    "Confirmed",
    "Preparing",
    "Ready"
];

const KDS_DISPLAY_STATUSES = [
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

let firstFirebaseLoad = true;

let clockInterval = null;

let elapsedInterval = null;


/* =====================================================
   DOM READY
====================================================== */

document.addEventListener("DOMContentLoaded", function () {

    initializeKitchenDisplay();

});


/* =====================================================
   INITIALIZE
====================================================== */

function initializeKitchenDisplay() {

    bindKdsEvents();

    updateKdsClock();

    clockInterval = setInterval(
        updateKdsClock,
        1000
    );

    startElapsedTimer();

    loadKitchenOrders();

}


/* =====================================================
   FIREBASE CHECK
====================================================== */

function getKitchenDatabase() {

    if (typeof firebase === "undefined") {

        throw new Error(
            "Firebase SDK is not loaded."
        );

    }

    if (
        typeof db === "undefined" ||
        !db ||
        typeof db.ref !== "function"
    ) {

        throw new Error(
            "Firebase database 'db' is not available."
        );

    }

    return db;

}


/* =====================================================
   EVENTS
====================================================== */

function bindKdsEvents() {

    const statusTabs =
        document.querySelectorAll(
            ".kds-status-tab"
        );


    statusTabs.forEach(function (button) {

        button.addEventListener(
            "click",
            function () {

                statusTabs.forEach(
                    function (tab) {
                        tab.classList.remove("active");
                    }
                );

                button.classList.add("active");

                selectedStatus =
                    button.dataset.status || "all";

                applyKitchenFilters();

            }
        );

    });


    const typeFilter =
        document.getElementById(
            "kdsTypeFilter"
        );


    if (typeFilter) {

        typeFilter.addEventListener(
            "change",
            function () {

                selectedOrderType =
                    typeFilter.value || "all";

                applyKitchenFilters();

            }
        );

    }


    const refreshButton =
        document.getElementById(
            "btnRefreshKDS"
        );


    if (refreshButton) {

        refreshButton.addEventListener(
            "click",
            function () {

                refreshKitchenOrders();

            }
        );

    }


    const soundButton =
        document.getElementById(
            "btnKitchenSound"
        );


    if (soundButton) {

        soundButton.addEventListener(
            "click",
            function () {

                toggleKitchenSound();

            }
        );

    }


    const fullscreenButton =
        document.getElementById(
            "btnFullscreenKDS"
        );


    if (fullscreenButton) {

        fullscreenButton.addEventListener(
            "click",
            function () {

                toggleFullscreen();

            }
        );

    }


    document.addEventListener(
        "fullscreenchange",
        updateFullscreenButton
    );

}


/* =====================================================
   LOAD ORDERS
====================================================== */

function loadKitchenOrders() {

    try {

        const database =
            getKitchenDatabase();


        if (ordersListener) {

            database
                .ref(KDS_ORDERS_PATH)
                .off(
                    "value",
                    ordersListener
                );

        }


        ordersListener = function (snapshot) {

            processOrdersSnapshot(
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
                        "KDS Firebase error:",
                        error
                    );

                    showKdsAlert(
                        "Unable to load kitchen orders: " +
                        error.message,
                        "error"
                    );

                    renderEmptyState(
                        "Unable to load orders."
                    );

                }
            );

    } catch (error) {

        console.error(
            "KDS initialization error:",
            error
        );

        showKdsAlert(
            error.message,
            "error"
        );

    }

}


/* =====================================================
   PROCESS FIREBASE SNAPSHOT
====================================================== */

function processOrdersSnapshot(snapshot) {

    const orders = [];

    const currentOrderIds = new Set();


    snapshot.forEach(function (childSnapshot) {

        const rawOrder =
            childSnapshot.val() || {};


        const order =
            normalizeKitchenOrder(
                rawOrder,
                childSnapshot.key
            );


        if (!order) {
            return;
        }


        if (
            KDS_ACTIVE_STATUSES.includes(
                order.status
            )
        ) {

            orders.push(order);

            currentOrderIds.add(
                order.firebaseKey
            );

        }

    });


    orders.sort(
        function (a, b) {

            return (
                getOrderTimestamp(b) -
                getOrderTimestamp(a)
            );

        }
    );


    if (!firstFirebaseLoad) {

        detectNewOrders(
            orders,
            currentOrderIds
        );

    }


    kitchenOrders = orders;

    previousOrderIds =
        currentOrderIds;

    firstFirebaseLoad = false;


    updateKdsStatistics();

    applyKitchenFilters();

}


/* =====================================================
   NORMALIZE ORDER
====================================================== */

function normalizeKitchenOrder(
    raw,
    firebaseKey
) {

    if (!raw || typeof raw !== "object") {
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


    const items =
        normalizeOrderItems(
            raw.items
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
            items,

        subtotal:
            Number(raw.subtotal) || 0,

        deliveryFee:
            Number(raw.deliveryFee) || 0,

        total:
            Number(raw.total) || 0,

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
   NORMALIZE STATUS
====================================================== */

function normalizeStatus(status) {

    const value =
        String(status || "")
            .trim()
            .toLowerCase();


    if (
        value === "new" ||
        value === "pending"
    ) {

        return "New";

    }


    if (
        value === "confirmed" ||
        value === "confirm"
    ) {

        return "Confirmed";

    }


    if (
        value === "preparing" ||
        value === "prepare" ||
        value === "in preparation"
    ) {

        return "Preparing";

    }


    if (
        value === "ready" ||
        value === "completed preparation"
    ) {

        return "Ready";

    }


    if (value === "completed") {
        return "Completed";
    }


    if (
        value === "cancelled" ||
        value === "canceled"
    ) {

        return "Cancelled";

    }


    return "New";

}


/* =====================================================
   NORMALIZE ORDER TYPE
====================================================== */

function normalizeOrderType(type) {

    const value =
        String(type || "")
            .trim()
            .toLowerCase();


    if (
        value === "dine-in" ||
        value === "dine in" ||
        value === "dinein"
    ) {

        return "Dine-in";

    }


    if (
        value === "delivery" ||
        value === "deliver"
    ) {

        return "Delivery";

    }


    if (
        value === "online" ||
        value === "online order"
    ) {

        return "Online";

    }


    return "Takeout";

}


/* =====================================================
   NORMALIZE ITEMS
====================================================== */

function normalizeOrderItems(items) {

    if (!items) {
        return [];
    }


    let sourceItems = [];


    if (Array.isArray(items)) {

        sourceItems = items;

    } else if (
        typeof items === "object"
    ) {

        sourceItems =
            Object.keys(items).map(
                function (key) {
                    return items[key];
                }
            );

    }


    return sourceItems
        .filter(function (item) {

            return (
                item &&
                typeof item === "object"
            );

        })
        .map(function (item) {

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

                price:
                    Number(
                        item.unitPrice ??
                        item.price ??
                        item.sellingPrice ??
                        0
                    ) || 0,

                unitPrice:
                    Number(
                        item.unitPrice ??
                        item.price ??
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

        });

}


/* =====================================================
   NORMALIZE DRINK
====================================================== */

function normalizeDrink(drink) {

    if (!drink) {
        return null;
    }


    if (typeof drink === "string") {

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
   NORMALIZE ADDONS
====================================================== */

function normalizeAddons(addons) {

    if (!addons) {
        return [];
    }


    let source = [];


    if (Array.isArray(addons)) {

        source = addons;

    } else if (
        typeof addons === "object"
    ) {

        source =
            Object.keys(addons).map(
                function (key) {
                    return addons[key];
                }
            );

    }


    return source
        .filter(Boolean)
        .map(function (addon) {

            if (
                typeof addon === "string"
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

        });

}


/* =====================================================
   FILTER ORDERS
====================================================== */

function applyKitchenFilters() {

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


    renderKitchenOrders(
        filteredKitchenOrders
    );

}


/* =====================================================
   STATISTICS
====================================================== */

function updateKdsStatistics() {

    const counts = {

        all: kitchenOrders.length,

        Confirmed: 0,

        Preparing: 0,

        Ready: 0

    };


    kitchenOrders.forEach(
        function (order) {

            if (
                Object.prototype.hasOwnProperty.call(
                    counts,
                    order.status
                )
            ) {

                counts[
                    order.status
                ]++;

            }

        }
    );


    setText(
        "countAll",
        counts.all
    );

    setText(
        "countConfirmed",
        counts.Confirmed
    );

    setText(
        "countPreparing",
        counts.Preparing
    );

    setText(
        "countReady",
        counts.Ready
    );

}


/* =====================================================
   RENDER ORDERS
====================================================== */

function renderKitchenOrders(
    orders
) {

    const grid =
        document.getElementById(
            "kdsOrdersGrid"
        );


    if (!grid) {
        return;
    }


    if (!orders.length) {

        renderEmptyState(
            getEmptyMessage()
        );

        return;

    }


    grid.innerHTML =
        orders
            .map(function (order) {

                return createOrderCard(
                    order
                );

            })
            .join("");


    bindOrderCardEvents();

}


/* =====================================================
   EMPTY MESSAGE
====================================================== */

function getEmptyMessage() {

    if (
        selectedStatus !== "all"
    ) {

        return (
            "No " +
            selectedStatus.toLowerCase() +
            " orders at the moment."
        );

    }


    if (
        selectedOrderType !== "all"
    ) {

        return (
            "No " +
            selectedOrderType +
            " orders at the moment."
        );

    }


    return "No active kitchen orders.";

}


/* =====================================================
   ORDER CARD
====================================================== */

function createOrderCard(
    order
) {

    const statusClass =
        order.status
            .toLowerCase()
            .replace(/\s+/g, "-");


    const newClass =
        !firstFirebaseLoad &&
        previousOrderIds.has(
            order.firebaseKey
        )
            ? ""
            : "";


    return `
        <article
            class="kds-order-card status-${escapeHtml(statusClass)} ${newClass}"
            data-order-id="${escapeHtml(order.firebaseKey)}"
        >

            ${createOrderHeader(order)}

            ${createOrderBody(order)}

            ${createOrderFooter(order)}

        </article>
    `;

}


/* =====================================================
   ORDER HEADER
====================================================== */

function createOrderHeader(order) {

    const orderNumber =
        order.orderId ||
        order.id;


    const orderTime =
        formatDateTime(
            getOrderTimestamp(order)
        );


    return `
        <div class="kds-order-header">

            <div class="kds-order-top">

                <div class="kds-order-number">

                    <strong>
                        #${escapeHtml(orderNumber)}
                    </strong>

                    <span class="kds-order-time">
                        ${escapeHtml(orderTime)}
                    </span>

                </div>


                <span class="kds-status-badge ${escapeHtml(
                    order.status.toLowerCase()
                )}">

                    ${escapeHtml(order.status)}

                </span>

            </div>


            <div class="kds-customer-info">

                <span
                    class="kds-info-chip customer"
                    title="${escapeHtml(order.customerName)}"
                >
                    👤 ${escapeHtml(order.customerName)}
                </span>


                <span class="kds-info-chip order-type">

                    ${getOrderTypeIcon(
                        order.orderType
                    )}

                    ${escapeHtml(
                        order.orderType
                    )}

                </span>


                ${order.tableNumber
                    ? `
                        <span class="kds-info-chip">
                            Table ${escapeHtml(
                                order.tableNumber
                            )}
                        </span>
                    `
                    : ""
                }

            </div>

        </div>
    `;

}


/* =====================================================
   ORDER BODY
====================================================== */

function createOrderBody(order) {

    const items =
        order.items || [];


    const itemHtml =
        items.length
            ? items
                .map(function (item) {

                    return createItemHtml(
                        item
                    );

                })
                .join("")
            : `
                <div class="kds-item">
                    <div class="kds-item-name">
                        No item details
                    </div>
                </div>
            `;


    return `
        <div class="kds-order-body">

            <div class="kds-items-title">
                Order Items
            </div>


            <div class="kds-item-list">

                ${itemHtml}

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
                        getOrderTimestamp(order)
                    )}"
                >
                    ${formatElapsedTime(
                        getOrderTimestamp(order)
                    )}
                </span>

            </div>

        </div>
    `;

}


/* =====================================================
   ITEM HTML
====================================================== */

function createItemHtml(item) {

    const quantity =
        Math.max(
            1,
            Number(item.quantity) || 1
        );


    let customizationHtml = "";


    if (item.selectedDrink) {

        customizationHtml += `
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

        const addonNames =
            item.selectedAddons
                .map(function (addon) {

                    return escapeHtml(
                        addon.name
                    );

                })
                .join(", ");


        customizationHtml += `
            <div class="kds-customization-row">

                <strong>Add-ons:</strong>

                ${addonNames}

            </div>
        `;

    }


    if (
        item.customization &&
        typeof item.customization === "string"
    ) {

        customizationHtml += `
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
                    ${quantity}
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
                customizationHtml
                    ? `
                        <div class="kds-customization">
                            ${customizationHtml}
                        </div>
                    `
                    : ""
            }

        </div>
    `;

}


/* =====================================================
   ORDER FOOTER
====================================================== */

function createOrderFooter(order) {

    let actionButton = "";


    if (
        order.status === "Confirmed"
    ) {

        actionButton = `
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

    } else if (
        order.status === "Preparing"
    ) {

        actionButton = `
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

    } else if (
        order.status === "Ready"
    ) {

        actionButton = `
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


    return `
        <div class="kds-order-footer">

            ${actionButton}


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
    `;

}


/* =====================================================
   BIND ORDER BUTTONS
====================================================== */

function bindOrderCardEvents() {

    const buttons =
        document.querySelectorAll(
            ".kds-action-btn"
        );


    buttons.forEach(function (button) {

        button.addEventListener(
            "click",
            function () {

                const orderId =
                    button.dataset.orderId;

                const action =
                    button.dataset.action;


                if (!orderId || !action) {
                    return;
                }


                if (
                    action === "cancel"
                ) {

                    cancelKitchenOrder(
                        orderId
                    );

                    return;

                }


                if (
                    action === "prepare"
                ) {

                    updateKitchenOrderStatus(
                        orderId,
                        "Preparing"
                    );

                    return;

                }


                if (
                    action === "ready"
                ) {

                    updateKitchenOrderStatus(
                        orderId,
                        "Ready"
                    );

                    return;

                }


                if (
                    action === "complete"
                ) {

                    updateKitchenOrderStatus(
                        orderId,
                        "Completed"
                    );

                }

            }
        );

    });

}


/* =====================================================
   UPDATE ORDER STATUS
====================================================== */

async function updateKitchenOrderStatus(
    firebaseKey,
    newStatus
) {

    if (!firebaseKey) {
        return;
    }


    try {

        const database =
            getKitchenDatabase();


        const updates = {

            status:
                newStatus,

            orderStatus:
                newStatus,

            updatedAt:
                Date.now()

        };


        await database
            .ref(
                `${KDS_ORDERS_PATH}/${firebaseKey}`
            )
            .update(updates);


        showKdsAlert(
            `Order updated to ${newStatus}.`,
            "success"
        );


    } catch (error) {

        console.error(
            "Unable to update order:",
            error
        );


        showKdsAlert(
            "Unable to update order: " +
            error.message,
            "error"
        );

    }

}


/* =====================================================
   CANCEL ORDER
====================================================== */

async function cancelKitchenOrder(
    firebaseKey
) {

    if (!firebaseKey) {
        return;
    }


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
            `Cancel order #${order.orderId}?`
        );


    if (!confirmed) {
        return;
    }


    await updateKitchenOrderStatus(
        firebaseKey,
        "Cancelled"
    );

}


/* =====================================================
   REFRESH
====================================================== */

function refreshKitchenOrders() {

    try {

        const database =
            getKitchenDatabase();


        database
            .ref(KDS_ORDERS_PATH)
            .once("value")
            .then(function (snapshot) {

                processOrdersSnapshot(
                    snapshot
                );

                showKdsAlert(
                    "Kitchen orders refreshed.",
                    "success"
                );

            })
            .catch(function (error) {

                console.error(
                    error
                );

                showKdsAlert(
                    "Refresh failed: " +
                    error.message,
                    "error"
                );

            });

    } catch (error) {

        showKdsAlert(
            error.message,
            "error"
        );

    }

}


/* =====================================================
   DETECT NEW ORDERS
====================================================== */

function detectNewOrders(
    orders,
    currentOrderIds
) {

    let hasNewOrder = false;


    orders.forEach(function (order) {

        if (
            !previousOrderIds.has(
                order.firebaseKey
            )
        ) {

            hasNewOrder = true;

        }

    });


    if (hasNewOrder && soundEnabled) {

        playKitchenSound();

    }

}


/* =====================================================
   SOUND
====================================================== */

function toggleKitchenSound() {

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

        playKitchenSound();

    }

}


function playKitchenSound() {

    const audio =
        document.getElementById(
            "kdsNotificationSound"
        );


    if (!audio) {
        return;
    }


    try {

        audio.currentTime = 0;

        const playPromise =
            audio.play();


        if (
            playPromise &&
            typeof playPromise.catch ===
                "function"
        ) {

            playPromise.catch(
                function () {
                    /*
                     Browser may block
                     automatic audio playback.
                    */
                }
            );

        }

    } catch (error) {

        console.warn(
            "Kitchen sound unavailable:",
            error
        );

    }

}


/* =====================================================
   CLOCK
====================================================== */

function updateKdsClock() {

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
   ELAPSED TIMER
====================================================== */

function startElapsedTimer() {

    updateElapsedTimers();


    elapsedInterval =
        setInterval(
            updateElapsedTimers,
            1000
        );

}


function updateElapsedTimers() {

    const timers =
        document.querySelectorAll(
            ".kds-elapsed-time"
        );


    timers.forEach(function (element) {

        const created =
            Number(
                element.dataset.created
            );


        if (!created) {
            return;
        }


        element.textContent =
            formatElapsedTime(
                created
            );


        const seconds =
            Math.floor(
                (
                    Date.now() -
                    created
                ) / 1000
            );


        element.classList.remove(
            "warning",
            "danger"
        );


        if (seconds >= 30 * 60) {

            element.classList.add(
                "danger"
            );

        } else if (
            seconds >= 15 * 60
        ) {

            element.classList.add(
                "warning"
            );

        }

    });

}


/* =====================================================
   ELAPSED FORMAT
====================================================== */

function formatElapsedTime(
    timestamp
) {

    const value =
        Number(timestamp);


    if (!value) {
        return "--";
    }


    const difference =
        Math.max(
            0,
            Date.now() - value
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
            String(minutes).padStart(2, "0") +
            "m"
        );

    }


    return (
        String(minutes).padStart(2, "0") +
        ":" +
        String(seconds).padStart(2, "0")
    );

}


/* =====================================================
   ORDER TIMESTAMP
====================================================== */

function getOrderTimestamp(order) {

    let timestamp =
        order.timestamp ||
        order.createdAt;


    if (
        typeof timestamp === "object" &&
        timestamp !== null
    ) {

        if (
            typeof timestamp.toMillis ===
            "function"
        ) {

            return timestamp.toMillis();

        }

    }


    if (
        typeof timestamp === "string"
    ) {

        const parsed =
            Date.parse(timestamp);


        if (!Number.isNaN(parsed)) {

            return parsed;

        }

    }


    const numeric =
        Number(timestamp);


    return (
        Number.isFinite(numeric) &&
        numeric > 0
    )
        ? numeric
        : Date.now();

}


/* =====================================================
   DATE FORMAT
====================================================== */

function formatDateTime(timestamp) {

    const value =
        getSafeTimestamp(
            timestamp
        );


    if (!value) {
        return "--";
    }


    return new Date(
        value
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


function getSafeTimestamp(value) {

    if (
        typeof value === "object" &&
        value !== null &&
        typeof value.toMillis ===
            "function"
    ) {

        return value.toMillis();

    }


    if (
        typeof value === "string"
    ) {

        const parsed =
            Date.parse(value);


        if (!Number.isNaN(parsed)) {
            return parsed;
        }

    }


    const numeric =
        Number(value);


    if (
        Number.isFinite(numeric) &&
        numeric > 0
    ) {

        return numeric;

    }


    return Date.now();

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

        case "Takeout":
        default:
            return "🥡";

    }

}


/* =====================================================
   EMPTY STATE
====================================================== */

function renderEmptyState(
    message
) {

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

function showKdsAlert(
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


    alert.hidden = false;

    alert.className =
        "kds-alert " +
        (type || "");


    alert.textContent =
        message;


    clearTimeout(
        showKdsAlert.timeout
    );


    showKdsAlert.timeout =
        setTimeout(
            function () {

                alert.hidden = true;

            },
            3500
        );

}


/* =====================================================
   FULLSCREEN
====================================================== */

async function toggleFullscreen() {

    try {

        if (!document.fullscreenElement) {

            await document.documentElement
                .requestFullscreen();

        } else {

            await document.exitFullscreen();

        }

    } catch (error) {

        console.warn(
            "Fullscreen unavailable:",
            error
        );

    }

}


function updateFullscreenButton() {

    const button =
        document.getElementById(
            "btnFullscreenKDS"
        );


    if (!button) {
        return;
    }


    if (document.fullscreenElement) {

        button.innerHTML =
            "<span>⛶</span> Exit Fullscreen";

    } else {

        button.innerHTML =
            "<span>⛶</span> Fullscreen";

    }

}


/* =====================================================
   TEXT HELPER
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


/* =====================================================
   HTML ESCAPE
====================================================== */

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
   CLEANUP
====================================================== */

function destroyKitchenDisplay() {

    try {

        if (
            ordersListener &&
            typeof db !== "undefined" &&
            db &&
            typeof db.ref === "function"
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
            "Unable to remove KDS listener:",
            error
        );

    }


    ordersListener = null;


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


/* =====================================================
   GLOBAL API
====================================================== */

window.PAPPRITO_KITCHEN_DISPLAY = {

    initialize:
        initializeKitchenDisplay,

    refresh:
        refreshKitchenOrders,

    updateStatus:
        updateKitchenOrderStatus,

    cancel:
        cancelKitchenOrder,

    toggleSound:
        toggleKitchenSound,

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
    refreshKitchenOrders;


window.updateKitchenOrderStatus =
    updateKitchenOrderStatus;


window.cancelKitchenOrder =
    cancelKitchenOrder;


window.destroyKitchenDisplay =
    destroyKitchenDisplay;

})();
