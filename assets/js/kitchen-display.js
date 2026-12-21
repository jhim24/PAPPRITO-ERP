/* =========================================================
   PAPPRITO
   KITCHEN DISPLAY SYSTEM
   File: assets/js/kitchen-display.js
   ========================================================= */

"use strict";


/* =========================================================
   CONFIG
   ========================================================= */

const KDS_ORDERS_PATH = "orders";

const KDS_ACTIVE_STATUSES = [
    "New",
    "Confirmed",
    "Preparing",
    "Ready"
];

const KDS_TERMINAL_STATUSES = [
    "Completed",
    "Cancelled"
];


/* =========================================================
   STATE
   ========================================================= */

let kitchenOrders = [];

let activeKdsStatus = "all";
let activeKdsType = "all";

let previousOrderIds = new Set();
let previousOrderStatuses = new Map();

let isFirstKdsLoad = true;

let kitchenSoundEnabled = true;
let kitchenAudioContext = null;

let kdsClockTimer = null;
let kdsElapsedTimer = null;

let kdsInitialized = false;

let kdsOrdersRef = null;
let kdsOrdersListenerAttached = false;

let kdsFirebaseRetryTimer = null;


/* =========================================================
   INITIALIZE
   ========================================================= */

function initializeKitchenDisplay() {

    if (kdsInitialized) {
        return;
    }

    /*
     * Only initialize when the Kitchen page
     * actually exists in the DOM.
     */
    const grid =
        document.getElementById(
            "kdsOrdersGrid"
        );

    if (!grid) {

        console.warn(
            "KDS: #kdsOrdersGrid was not found. " +
            "Kitchen page may not be loaded yet."
        );

        return;

    }

    kdsInitialized = true;

    console.log(
        "🍳 PAPPRITO KDS initializing..."
    );

    bindKdsEvents();

    updateKdsClock();

    updateKitchenSoundButton();

    if (!kdsClockTimer) {

        kdsClockTimer =
            setInterval(
                updateKdsClock,
                1000
            );

    }

    if (!kdsElapsedTimer) {

        kdsElapsedTimer =
            setInterval(
                updateElapsedTimes,
                1000
            );

    }

    loadKitchenOrders();

}


/* =========================================================
   EVENTS
   ========================================================= */

function bindKdsEvents() {

    const statusTabs =
        document.querySelectorAll(
            ".kds-status-tab"
        );

    statusTabs.forEach(
        function (tab) {

            tab.addEventListener(
                "click",
                function () {

                    statusTabs.forEach(
                        function (item) {

                            item.classList.remove(
                                "active"
                            );

                        }
                    );

                    tab.classList.add(
                        "active"
                    );

                    activeKdsStatus =
                        tab.dataset.status ||
                        "all";

                    renderKitchenOrders();

                }
            );

        }
    );


    const typeFilter =
        document.getElementById(
            "kdsTypeFilter"
        );

    if (typeFilter) {

        activeKdsType =
            normalizeOrderType(
                typeFilter.value ||
                "all"
            );

        /*
         * "all" must remain "all".
         */
        if (
            String(
                typeFilter.value ||
                ""
            ).toLowerCase() === "all"
        ) {

            activeKdsType = "all";

        }

        typeFilter.addEventListener(
            "change",
            function () {

                const value =
                    typeFilter.value ||
                    "all";

                if (
                    String(
                        value
                    ).toLowerCase() === "all"
                ) {

                    activeKdsType = "all";

                } else {

                    activeKdsType =
                        normalizeOrderType(
                            value
                        );

                }

                renderKitchenOrders();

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

                loadKitchenOrders(
                    true
                );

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
            toggleKitchenSound
        );

    }


    const fullscreenButton =
        document.getElementById(
            "btnFullscreenKDS"
        );

    if (fullscreenButton) {

        fullscreenButton.addEventListener(
            "click",
            toggleKdsFullscreen
        );

    }


    /*
     * Event delegation for dynamically
     * generated KDS action buttons.
     */
    document.addEventListener(
        "click",
        handleKdsActionClick
    );

}


/* =========================================================
   GET FIREBASE DATABASE
   ========================================================= */

function getKdsDatabase() {

    /*
     * PAPPRITO ERP uses the global database
     * created by firebase-config.js.
     */
    if (
        typeof window !== "undefined" &&
        window.db &&
        typeof window.db.ref === "function"
    ) {

        return window.db;

    }


    /*
     * Fallback for classic Firebase scripts
     * where db is exposed globally.
     */
    try {

        if (
            typeof db !== "undefined" &&
            db &&
            typeof db.ref === "function"
        ) {

            return db;

        }

    } catch (error) {

        console.warn(
            "KDS: global db is not available.",
            error
        );

    }


    return null;

}


/* =========================================================
   LOAD FIREBASE ORDERS
   ========================================================= */

function loadKitchenOrders(
    showLoading = false
) {

    const grid =
        document.getElementById(
            "kdsOrdersGrid"
        );


    if (
        showLoading &&
        grid
    ) {

        grid.innerHTML = `
            <div class="kds-loading-state">
                <div class="kds-spinner"></div>

                <h2>
                    Refreshing Kitchen Orders
                </h2>

                <p>
                    Please wait...
                </p>
            </div>
        `;

    }


    /*
     * Firebase SDK check.
     */
    if (
        typeof firebase === "undefined"
    ) {

        console.error(
            "KDS: Firebase SDK is not loaded."
        );

        showKdsAlert(
            "Firebase SDK is not loaded.",
            "error"
        );

        scheduleKdsFirebaseRetry();

        return;

    }


    const database =
        getKdsDatabase();


    if (
        !database
    ) {

        console.error(
            "KDS: Firebase Realtime Database is not available."
        );

        showKdsAlert(
            "Firebase Realtime Database is not available.",
            "error"
        );

        scheduleKdsFirebaseRetry();

        return;

    }


    clearKdsFirebaseRetry();


    try {

        /*
         * Create the reference only once.
         */
        if (
            !kdsOrdersRef
        ) {

            kdsOrdersRef =
                database.ref(
                    KDS_ORDERS_PATH
                );

        }


        /*
         * Do not attach duplicate listeners.
         */
        if (
            kdsOrdersListenerAttached
        ) {

            /*
             * Manual refresh can simply
             * read the current data.
             */
            kdsOrdersRef.once(
                "value"
            )
            .catch(
                function (error) {

                    console.error(
                        "KDS manual refresh error:",
                        error
                    );

                    showKdsAlert(
                        "Unable to refresh kitchen orders.",
                        "error"
                    );

                }
            );

            return;

        }


        kdsOrdersListenerAttached =
            true;


        console.log(
            "🍳 KDS connecting to Firebase path:",
            KDS_ORDERS_PATH
        );


        kdsOrdersRef.on(
            "value",
            function (snapshot) {

                processKitchenOrdersSnapshot(
                    snapshot
                );

            },
            function (error) {

                console.error(
                    "❌ KDS Firebase error:",
                    error
                );


                kdsOrdersListenerAttached =
                    false;


                showKdsAlert(
                    "Unable to load kitchen orders. " +
                    (
                        error &&
                        error.message
                            ? error.message
                            : "Firebase permission or connection error."
                    ),
                    "error"
                );

            }
        );


        /*
         * Also perform an immediate read.
         * This helps when the listener is attached
         * during a dynamic page transition.
         */
        kdsOrdersRef.once(
            "value"
        )
        .then(
            function (snapshot) {

                /*
                 * The realtime listener may already
                 * have processed the same snapshot.
                 *
                 * We still process it because this
                 * guarantees an initial render.
                 */
                processKitchenOrdersSnapshot(
                    snapshot
                );

            }
        )
        .catch(
            function (error) {

                console.error(
                    "KDS initial Firebase read error:",
                    error
                );

            }
        );

    } catch (error) {

        console.error(
            "KDS load error:",
            error
        );


        kdsOrdersListenerAttached =
            false;


        showKdsAlert(
            "Unable to connect to the orders database.",
            "error"
        );


        scheduleKdsFirebaseRetry();

    }

}


/* =========================================================
   PROCESS FIREBASE SNAPSHOT
   ========================================================= */

function processKitchenOrdersSnapshot(
    snapshot
) {

    try {

        const data =
            snapshot &&
            typeof snapshot.val === "function"
                ? (
                    snapshot.val() ||
                    {}
                )
                : {};


        const normalizedOrders = [];


        if (
            data &&
            typeof data === "object"
        ) {

            Object.keys(
                data
            ).forEach(
                function (key) {

                    const rawOrder =
                        data[key];


                    if (
                        !rawOrder ||
                        typeof rawOrder !== "object"
                    ) {

                        return;

                    }


                    normalizedOrders.push(
                        normalizeKitchenOrder(
                            rawOrder,
                            key
                        )
                    );

                }
            );

        }


        normalizedOrders.sort(
            function (a, b) {

                return (
                    getOrderTimestamp(b) -
                    getOrderTimestamp(a)
                );

            }
        );


        detectNewKitchenOrders(
            normalizedOrders
        );


        kitchenOrders =
            normalizedOrders;


        renderKitchenOrders();


        /*
         * Remove loading state if it exists.
         */
        const grid =
            document.getElementById(
                "kdsOrdersGrid"
            );


        if (
            grid
        ) {

            grid.classList.remove(
                "loading"
            );

        }


        console.log(
            "🍳 KDS orders loaded:",
            normalizedOrders.length
        );

    } catch (error) {

        console.error(
            "KDS snapshot processing error:",
            error
        );


        showKdsAlert(
            "Unable to process kitchen orders.",
            "error"
        );

    }

}


/* =========================================================
   FIREBASE RETRY
   ========================================================= */

function scheduleKdsFirebaseRetry() {

    if (
        kdsFirebaseRetryTimer
    ) {

        return;

    }


    kdsFirebaseRetryTimer =
        window.setTimeout(
            function () {

                kdsFirebaseRetryTimer =
                    null;

                loadKitchenOrders();

            },
            3000
        );

}


function clearKdsFirebaseRetry() {

    if (
        kdsFirebaseRetryTimer
    ) {

        window.clearTimeout(
            kdsFirebaseRetryTimer
        );

        kdsFirebaseRetryTimer =
            null;

    }

}


/* =========================================================
   NORMALIZE ORDER
   ========================================================= */

function normalizeKitchenOrder(
    rawOrder,
    firebaseKey
) {

    const rawStatus =
        rawOrder.status ||
        rawOrder.orderStatus ||
        "New";


    const status =
        normalizeOrderStatus(
            rawStatus
        );


    const rawType =
        rawOrder.orderType ||
        rawOrder.type ||
        "Takeout";


    const orderType =
        normalizeOrderType(
            rawType
        );


    let items =
        rawOrder.items ||
        rawOrder.cartItems ||
        rawOrder.products ||
        [];


    if (
        !Array.isArray(items)
    ) {

        if (
            typeof items === "object" &&
            items !== null
        ) {

            items =
                Object.keys(
                    items
                )
                .map(
                    function (key) {

                        return items[key];

                    }
                );

        } else {

            items = [];

        }

    }


    items =
        items.map(
            normalizeKitchenItem
        );


    return {

        ...rawOrder,

        firebaseKey:
            firebaseKey,

        id:
            rawOrder.id ||
            rawOrder.orderId ||
            firebaseKey,

        orderId:
            rawOrder.orderId ||
            rawOrder.id ||
            firebaseKey,

        status:
            status,

        orderStatus:
            status,

        orderType:
            orderType,

        customerName:
            rawOrder.customerName ||
            rawOrder.customer ||
            rawOrder.name ||
            "Walk-in Customer",

        mobile:
            rawOrder.mobile ||
            rawOrder.phone ||
            "",

        branch:
            rawOrder.branch ||
            "",

        tableNumber:
            rawOrder.tableNumber ||
            rawOrder.table ||
            "",

        deliveryAddress:
            rawOrder.deliveryAddress ||
            rawOrder.address ||
            "",

        paymentMethod:
            rawOrder.paymentMethod ||
            rawOrder.payment ||
            "",

        notes:
            rawOrder.notes ||
            rawOrder.note ||
            "",

        items:
            items

    };

}


/* =========================================================
   NORMALIZE ITEM
   ========================================================= */

function normalizeKitchenItem(item) {

    if (
        !item ||
        typeof item !== "object"
    ) {

        return {

            name:
                String(
                    item ||
                    "Item"
                ),

            quantity:
                1,

            description:
                "",

            customization:
                null,

            selectedDrink:
                null,

            selectedAddons:
                []

        };

    }


    let selectedAddons =
        item.selectedAddons ||
        item.addons ||
        item.addOns ||
        [];


    if (
        !Array.isArray(
            selectedAddons
        )
    ) {

        if (
            typeof selectedAddons === "object" &&
            selectedAddons !== null
        ) {

            selectedAddons =
                Object.keys(
                    selectedAddons
                )
                .map(
                    function (key) {

                        return selectedAddons[key];

                    }
                );

        } else {

            selectedAddons = [];

        }

    }


    return {

        ...item,

        name:
            item.name ||
            item.productName ||
            item.title ||
            "Unnamed Item",

        quantity:
            Math.max(
                1,
                Number(
                    item.quantity
                ) || 1
            ),

        description:
            item.description ||
            "",

        customization:
            item.customization ||
            null,

        selectedDrink:
            item.selectedDrink ||
            item.drink ||
            null,

        selectedAddons:
            selectedAddons

    };

}


/* =========================================================
   STATUS NORMALIZATION
   ========================================================= */

function normalizeOrderStatus(status) {

    const value =
        String(
            status || ""
        )
        .trim()
        .toLowerCase();


    if (
        value === "pending" ||
        value === "new" ||
        value === "received"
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
        value === "in preparation" ||
        value === "processing"
    ) {

        return "Preparing";

    }


    if (
        value === "ready" ||
        value === "ready for pickup" ||
        value === "ready for delivery"
    ) {

        return "Ready";

    }


    if (
        value === "completed" ||
        value === "complete" ||
        value === "served"
    ) {

        return "Completed";

    }


    if (
        value === "cancelled" ||
        value === "canceled" ||
        value === "rejected"
    ) {

        return "Cancelled";

    }


    return "New";

}


/* =========================================================
   ORDER TYPE NORMALIZATION
   ========================================================= */

function normalizeOrderType(type) {

    const raw =
        String(
            type || ""
        )
        .trim();


    if (
        raw.toLowerCase() === "all"
    ) {

        return "all";

    }


    const value =
        raw.toLowerCase();


    if (
        value === "dine-in" ||
        value === "dine in" ||
        value === "dinein"
    ) {

        return "Dine-in";

    }


    if (
        value === "takeout" ||
        value === "take-out" ||
        value === "take out"
    ) {

        return "Takeout";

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


    return raw || "Takeout";

}


/* =========================================================
   NEW ORDER DETECTION
   ========================================================= */

function detectNewKitchenOrders(
    orders
) {

    const currentIds =
        new Set();


    const currentStatuses =
        new Map();


    orders.forEach(
        function (order) {

            const key =
                getOrderKey(
                    order
                );


            if (!key) {
                return;
            }


            currentIds.add(
                key
            );


            currentStatuses.set(
                key,
                order.status
            );

        }
    );


    if (
        !isFirstKdsLoad
    ) {

        let newOrderFound =
            false;


        orders.forEach(
            function (order) {

                const key =
                    getOrderKey(
                        order
                    );


                if (!key) {
                    return;
                }


                const currentStatus =
                    order.status;


                const previousStatus =
                    previousOrderStatuses.get(
                        key
                    );


                /*
                 * Brand-new Firebase order.
                 */
                const isNewId =
                    !previousOrderIds.has(
                        key
                    );


                /*
                 * Existing order that has moved
                 * from terminal status into an
                 * active kitchen status.
                 */
                const returnedToKitchen =
                    previousStatus &&
                    KDS_TERMINAL_STATUSES.includes(
                        previousStatus
                    ) &&
                    KDS_ACTIVE_STATUSES.includes(
                        currentStatus
                    );


                /*
                 * Existing order that changed
                 * into New or Confirmed.
                 */
                const newlyAccepted =
                    previousStatus &&
                    previousStatus !== currentStatus &&
                    (
                        currentStatus === "New" ||
                        currentStatus === "Confirmed"
                    );


                if (
                    (
                        isNewId ||
                        returnedToKitchen ||
                        newlyAccepted
                    ) &&
                    isNewKitchenOrder(
                        order
                    )
                ) {

                    newOrderFound =
                        true;

                }

            }
        );


        if (
            newOrderFound
        ) {

            playKitchenNotification();

            showKdsAlert(
                "New kitchen order received!",
                "success"
            );

        }

    }


    previousOrderIds =
        currentIds;


    previousOrderStatuses =
        currentStatuses;


    isFirstKdsLoad =
        false;

}


/* =========================================================
   NEW KITCHEN ORDER
   ========================================================= */

function isNewKitchenOrder(
    order
) {

    return (
        order &&
        (
            order.status === "New" ||
            order.status === "Confirmed"
        )
    );

}


/* =========================================================
   FILTER ORDERS
   ========================================================= */

function getFilteredKitchenOrders() {

    return kitchenOrders.filter(
        function (order) {

            if (
                !isActiveKitchenOrder(
                    order
                )
            ) {

                return false;

            }


            if (
                activeKdsStatus !== "all" &&
                order.status !==
                    activeKdsStatus
            ) {

                return false;

            }


            if (
                activeKdsType !== "all" &&
                normalizeOrderType(
                    order.orderType
                ) !== activeKdsType
            ) {

                return false;

            }


            return true;

        }
    );

}


/* =========================================================
   ACTIVE ORDER
   ========================================================= */

function isActiveKitchenOrder(
    order
) {

    return (
        order &&
        KDS_ACTIVE_STATUSES.includes(
            order.status
        )
    );

}


/* =========================================================
   RENDER
   ========================================================= */

function renderKitchenOrders() {

    updateKdsCounts();


    const grid =
        document.getElementById(
            "kdsOrdersGrid"
        );


    if (!grid) {

        return;

    }


    const orders =
        getFilteredKitchenOrders();


    if (!orders.length) {

        grid.innerHTML = `
            <div class="kds-empty-state">

                <div class="kds-empty-icon">
                    🍽️
                </div>

                <h2>
                    No Kitchen Orders
                </h2>

                <p>
                    There are no active orders
                    matching the selected filter.
                </p>

            </div>
        `;

        return;

    }


    grid.innerHTML =
        orders
            .map(
                renderKitchenOrderCard
            )
            .join("");


    updateElapsedTimes();

}


/* =========================================================
   ORDER COUNTS
   ========================================================= */

function updateKdsCounts() {

    const all =
        kitchenOrders.filter(
            isActiveKitchenOrder
        ).length;


    const confirmed =
        kitchenOrders.filter(
            function (order) {

                return (
                    order.status ===
                    "Confirmed"
                );

            }
        ).length;


    const preparing =
        kitchenOrders.filter(
            function (order) {

                return (
                    order.status ===
                    "Preparing"
                );

            }
        ).length;


    const ready =
        kitchenOrders.filter(
            function (order) {

                return (
                    order.status ===
                    "Ready"
                );

            }
        ).length;


    setElementText(
        "countAll",
        all
    );


    setElementText(
        "countConfirmed",
        confirmed
    );


    setElementText(
        "countPreparing",
        preparing
    );


    setElementText(
        "countReady",
        ready
    );

}


/* =========================================================
   ORDER CARD
   ========================================================= */

function renderKitchenOrderCard(
    order
) {

    const statusClass =
        "status-" +
        String(
            order.status
        )
        .toLowerCase();


    const orderNumber =
        order.orderId ||
        order.id ||
        "ORDER";


    const timestamp =
        getOrderTimestamp(
            order
        );


    const elapsed =
        formatElapsedTime(
            timestamp
        );


    const itemsHtml =
        order.items.length
            ? order.items
                .map(
                    renderKitchenItem
                )
                .join("")
            : `
                <div class="kds-item">

                    <div class="kds-item-content">

                        <div class="kds-item-name">
                            No items found
                        </div>

                    </div>

                </div>
            `;


    const customerHtml =
        escapeHtml(
            order.customerName
        );


    const extraInfo =
        renderOrderExtraInfo(
            order
        );


    const noteHtml =
        order.notes
            ? `
                <div class="kds-order-note">

                    <strong>
                        Note:
                    </strong>

                    ${escapeHtml(
                        order.notes
                    )}

                </div>
            `
            : "";


    const actionHtml =
        renderOrderActions(
            order
        );


    return `
        <article
            class="kds-order-card ${statusClass}"
            data-order-id="${escapeAttribute(
                getOrderKey(order)
            )}"
        >

            <div class="kds-order-header">

                <div class="kds-order-top">

                    <div class="kds-order-number">
                        #${escapeHtml(
                            orderNumber
                        )}
                    </div>

                    <div class="kds-order-time">
                        ${formatOrderTime(
                            order
                        )}
                    </div>

                </div>


                <span
                    class="kds-status-badge ${statusClass}"
                >
                    ${escapeHtml(
                        order.status
                    )}
                </span>

            </div>


            <div class="kds-customer-info">

                <span class="kds-info-chip customer">

                    👤

                    ${customerHtml}

                </span>


                <span class="kds-info-chip order-type">

                    ${getOrderTypeIcon(
                        order.orderType
                    )}

                    ${escapeHtml(
                        order.orderType
                    )}

                </span>


                ${extraInfo}

            </div>


            <div class="kds-order-body">

                <div class="kds-items-title">
                    ORDER ITEMS
                </div>


                <div class="kds-item-list">
                    ${itemsHtml}
                </div>


                ${noteHtml}


                <div
                    class="kds-elapsed"
                    data-created="${timestamp}"
                >

                    <span class="kds-elapsed-time">
                        ${elapsed}
                    </span>

                </div>

            </div>


            <div class="kds-order-footer">

                ${actionHtml}

            </div>

        </article>
    `;

}


/* =========================================================
   ORDER EXTRA INFO
   ========================================================= */

function renderOrderExtraInfo(
    order
) {

    let html = "";


    if (
        order.tableNumber
    ) {

        html += `
            <span class="kds-info-chip">

                🪑

                Table
                ${escapeHtml(
                    order.tableNumber
                )}

            </span>
        `;

    }


    if (
        order.branch &&
        order.orderType !== "Dine-in"
    ) {

        html += `
            <span class="kds-info-chip">

                📍

                ${escapeHtml(
                    order.branch
                )}

            </span>
        `;

    }


    if (
        order.deliveryAddress &&
        (
            order.orderType === "Delivery" ||
            order.orderType === "Online"
        )
    ) {

        html += `
            <span class="kds-info-chip">

                🏠

                ${escapeHtml(
                    order.deliveryAddress
                )}

            </span>
        `;

    }


    if (
        order.paymentMethod
    ) {

        html += `
            <span class="kds-info-chip">

                💳

                ${escapeHtml(
                    order.paymentMethod
                )}

            </span>
        `;

    }


    return html;

}


/* =========================================================
   ITEM CARD
   ========================================================= */

function renderKitchenItem(
    item
) {

    const quantity =
        Math.max(
            1,
            Number(
                item.quantity
            ) || 1
        );


    const customizationHtml =
        renderCustomization(
            item
        );


    return `
        <div class="kds-item">

            <div class="kds-item-main">

                <div class="kds-item-qty">
                    ${quantity}×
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


                    ${customizationHtml}

                </div>

            </div>

        </div>
    `;

}


/* =========================================================
   CUSTOMIZATION
   ========================================================= */

function renderCustomization(
    item
) {

    const rows = [];


    const drink =
        item.selectedDrink ||
        (
            item.customization &&
            item.customization.drink
        );


    if (
        drink
    ) {

        const drinkName =
            typeof drink === "object"
                ? (
                    drink.name ||
                    drink.productName ||
                    drink.title ||
                    "Selected Drink"
                )
                : drink;


        rows.push(`
            <div class="kds-customization-row">

                <strong>
                    Drink:
                </strong>

                ${escapeHtml(
                    drinkName
                )}

            </div>
        `);

    }


    const addons =
        item.selectedAddons ||
        (
            item.customization &&
            (
                item.customization.addons ||
                item.customization.addOns
            )
        ) ||
        [];


    if (
        Array.isArray(
            addons
        )
    ) {

        addons.forEach(
            function (addon) {

                const addonName =
                    typeof addon === "object"
                        ? (
                            addon.name ||
                            addon.productName ||
                            addon.title ||
                            "Add-on"
                        )
                        : addon;


                rows.push(`
                    <div class="kds-customization-row">

                        <strong>
                            Add-on:
                        </strong>

                        ${escapeHtml(
                            addonName
                        )}

                    </div>
                `);

            }
        );

    }


    if (
        item.customization &&
        typeof item.customization === "object"
    ) {

        const customization =
            item.customization;


        if (
            customization.size
        ) {

            rows.push(`
                <div class="kds-customization-row">

                    <strong>
                        Size:
                    </strong>

                    ${escapeHtml(
                        customization.size
                    )}

                </div>
            `);

        }

    }


    if (
        !rows.length
    ) {

        return "";

    }


    return `
        <div class="kds-customization">

            ${rows.join("")}

        </div>
    `;

}


/* =========================================================
   ACTION BUTTONS
   ========================================================= */

function renderOrderActions(
    order
) {

    let html = "";


    if (
        order.status === "New"
    ) {

        html += `
            <div class="kds-waiting-message">
                Waiting for confirmation
            </div>
        `;

    }


    else if (
        order.status === "Confirmed"
    ) {

        html += `
            <button
                type="button"
                class="kds-action-btn prepare"
                data-kds-action="prepare"
                data-order-id="${escapeAttribute(
                    getOrderKey(order)
                )}"
            >
                Start Preparing
            </button>
        `;

    }


    else if (
        order.status === "Preparing"
    ) {

        html += `
            <button
                type="button"
                class="kds-action-btn ready"
                data-kds-action="ready"
                data-order-id="${escapeAttribute(
                    getOrderKey(order)
                )}"
            >
                Mark Ready
            </button>
        `;

    }


    else if (
        order.status === "Ready"
    ) {

        html += `
            <button
                type="button"
                class="kds-action-btn complete"
                data-kds-action="complete"
                data-order-id="${escapeAttribute(
                    getOrderKey(order)
                )}"
            >
                Complete Order
            </button>
        `;

    }


    if (
        order.status === "New" ||
        order.status === "Confirmed" ||
        order.status === "Preparing"
    ) {

        html += `
            <button
                type="button"
                class="kds-action-btn cancel"
                data-kds-action="cancel"
                data-order-id="${escapeAttribute(
                    getOrderKey(order)
                )}"
            >
                Cancel
            </button>
        `;

    }


    return html;

}


/* =========================================================
   HANDLE ACTIONS
   ========================================================= */

async function handleKdsActionClick(
    event
) {

    const button =
        event.target.closest(
            "[data-kds-action]"
        );


    if (
        !button
    ) {

        return;

    }


    const action =
        button.dataset.kdsAction;


    const orderId =
        button.dataset.orderId;


    if (
        !action ||
        !orderId
    ) {

        return;

    }


    if (
        button.disabled
    ) {

        return;

    }


    button.disabled =
        true;


    try {

        if (
            action === "prepare"
        ) {

            await updateKitchenOrderStatus(
                orderId,
                "Preparing"
            );

        }


        else if (
            action === "ready"
        ) {

            await updateKitchenOrderStatus(
                orderId,
                "Ready"
            );

        }


        else if (
            action === "complete"
        ) {

            await updateKitchenOrderStatus(
                orderId,
                "Completed"
            );

        }


        else if (
            action === "cancel"
        ) {

            const confirmed =
                window.confirm(
                    "Are you sure you want to cancel this order?"
                );


            if (
                !confirmed
            ) {

                return;

            }


            await updateKitchenOrderStatus(
                orderId,
                "Cancelled"
            );

        }

    } catch (error) {

        console.error(
            "KDS action error:",
            error
        );


        showKdsAlert(
            error.message ||
            "Unable to update order.",
            "error"
        );

    } finally {

        button.disabled =
            false;

    }

}


/* =========================================================
   UPDATE ORDER STATUS
   ========================================================= */

async function updateKitchenOrderStatus(
    orderId,
    newStatus
) {

    const database =
        getKdsDatabase();


    if (
        !database
    ) {

        throw new Error(
            "Firebase Realtime Database is not available."
        );

    }


    const order =
        findKitchenOrder(
            orderId
        );


    if (
        !order
    ) {

        throw new Error(
            "Order could not be found."
        );

    }


    const firebaseKey =
        order.firebaseKey ||
        order.id ||
        order.orderId;


    if (
        !firebaseKey
    ) {

        throw new Error(
            "Firebase order key is missing."
        );

    }


    const currentStatus =
        order.status;


    const validTransition =
        isValidKdsTransition(
            currentStatus,
            newStatus
        );


    if (
        !validTransition
    ) {

        throw new Error(
            `Invalid order status transition: ${currentStatus} → ${newStatus}`
        );

    }


    const now =
        Date.now();


    const updates = {

        status:
            newStatus,

        orderStatus:
            newStatus,

        updatedAt:
            now,

        kitchenUpdatedAt:
            now

    };


    if (
        newStatus === "Preparing"
    ) {

        updates.preparingAt =
            now;

    }


    if (
        newStatus === "Ready"
    ) {

        updates.readyAt =
            now;

    }


    if (
        newStatus === "Completed"
    ) {

        updates.completedAt =
            now;

    }


    if (
        newStatus === "Cancelled"
    ) {

        updates.cancelledAt =
            now;

    }


    await database
        .ref(
            `${KDS_ORDERS_PATH}/${firebaseKey}`
        )
        .update(
            updates
        );


    showKdsAlert(
        `Order ${
            order.orderId ||
            order.id
        } → ${newStatus}`,
        "success"
    );

}


/* =========================================================
   VALIDATE STATUS TRANSITION
   ========================================================= */

function isValidKdsTransition(
    currentStatus,
    newStatus
) {

    if (
        newStatus === "Cancelled"
    ) {

        return (
            currentStatus === "New" ||
            currentStatus === "Confirmed" ||
            currentStatus === "Preparing"
        );

    }


    if (
        currentStatus === "Confirmed" &&
        newStatus === "Preparing"
    ) {

        return true;

    }


    if (
        currentStatus === "Preparing" &&
        newStatus === "Ready"
    ) {

        return true;

    }


    if (
        currentStatus === "Ready" &&
        newStatus === "Completed"
    ) {

        return true;

    }


    return false;

}


/* =========================================================
   FIND ORDER
   ========================================================= */

function findKitchenOrder(
    orderId
) {

    const target =
        String(
            orderId
        );


    return kitchenOrders.find(
        function (order) {

            return (
                getOrderKey(
                    order
                ) === target
            );

        }
    );

}


/* =========================================================
   ORDER KEY
   ========================================================= */

function getOrderKey(
    order
) {

    return String(
        order.firebaseKey ||
        order.id ||
        order.orderId ||
        ""
    );

}


/* =========================================================
   ORDER TIMESTAMP
   ========================================================= */

function getOrderTimestamp(
    order
) {

    if (
        !order ||
        typeof order !== "object"
    ) {

        return Date.now();

    }


    const possibleValues = [

        order.createdAt,

        order.created_at,

        order.timestamp,

        order.orderDate,

        order.date,

        order.created,

        order.updatedAt

    ];


    for (
        let i = 0;
        i < possibleValues.length;
        i++
    ) {

        const value =
            possibleValues[i];


        if (
            value === undefined ||
            value === null ||
            value === ""
        ) {

            continue;

        }


        const timestamp =
            parseTimestamp(
                value
            );


        if (
            timestamp > 0
        ) {

            return timestamp;

        }

    }


    /*
     * Do not use an old/invalid timestamp.
     */
    return Date.now();

}


/* =========================================================
   PARSE TIMESTAMP
   ========================================================= */

function parseTimestamp(
    value
) {

    if (
        value &&
        typeof value === "object"
    ) {

        if (
            typeof value.toMillis ===
            "function"
        ) {

            const millis =
                value.toMillis();


            if (
                Number.isFinite(
                    millis
                )
            ) {

                return millis;

            }

        }


        if (
            typeof value.seconds ===
            "number"
        ) {

            return (
                value.seconds * 1000 +
                Math.floor(
                    (
                        value.nanoseconds ||
                        0
                    ) / 1000000
                )
            );

        }


        if (
            typeof value._seconds ===
            "number"
        ) {

            return (
                value._seconds * 1000 +
                Math.floor(
                    (
                        value._nanoseconds ||
                        0
                    ) / 1000000
                )
            );

        }

    }


    if (
        value instanceof Date
    ) {

        return value.getTime();

    }


    if (
        typeof value === "number"
    ) {

        if (
            !Number.isFinite(
                value
            ) ||
            value <= 0
        ) {

            return 0;

        }


        return value < 10000000000
            ? value * 1000
            : value;

    }


    if (
        typeof value === "string"
    ) {

        const trimmed =
            value.trim();


        if (
            !trimmed
        ) {

            return 0;

        }


        const numeric =
            Number(
                trimmed
            );


        if (
            Number.isFinite(
                numeric
            ) &&
            numeric > 0
        ) {

            return numeric < 10000000000
                ? numeric * 1000
                : numeric;

        }


        const parsed =
            Date.parse(
                trimmed
            );


        if (
            !Number.isNaN(
                parsed
            )
        ) {

            return parsed;

        }

    }


    return 0;

}


/* =========================================================
   FORMAT ORDER TIME
   ========================================================= */

function formatOrderTime(
    order
) {

    const timestamp =
        getOrderTimestamp(
            order
        );


    if (
        !timestamp
    ) {

        return "--:--";

    }


    try {

        return new Intl.DateTimeFormat(
            undefined,
            {
                hour: "2-digit",
                minute: "2-digit"
            }
        )
        .format(
            new Date(
                timestamp
            )
        );

    } catch (error) {

        return new Date(
            timestamp
        )
        .toLocaleTimeString(
            [],
            {
                hour: "2-digit",
                minute: "2-digit"
            }
        );

    }

}


/* =========================================================
   ELAPSED TIME
   ========================================================= */

function formatElapsedTime(
    timestamp
) {

    const created =
        Number(
            timestamp
        );


    if (
        !created ||
        !Number.isFinite(
            created
        )
    ) {

        return "00:00";

    }


    let seconds =
        Math.floor(
            (
                Date.now() -
                created
            ) / 1000
        );


    if (
        seconds < 0
    ) {

        seconds = 0;

    }


    const hours =
        Math.floor(
            seconds / 3600
        );


    seconds %=
        3600;


    const minutes =
        Math.floor(
            seconds / 60
        );


    seconds %=
        60;


    if (
        hours > 0
    ) {

        return (
            String(
                hours
            )
            .padStart(
                2,
                "0"
            ) +
            ":" +
            String(
                minutes
            )
            .padStart(
                2,
                "0"
            ) +
            ":" +
            String(
                seconds
            )
            .padStart(
                2,
                "0"
            )
        );

    }


    return (
        String(
            minutes
        )
        .padStart(
            2,
            "0"
        ) +
        ":" +
        String(
            seconds
        )
        .padStart(
            2,
            "0"
        )
    );

}


/* =========================================================
   UPDATE ELAPSED TIMES
   ========================================================= */

function updateElapsedTimes() {

    const elapsedElements =
        document.querySelectorAll(
            ".kds-elapsed[data-created]"
        );


    elapsedElements.forEach(
        function (element) {

            const timestamp =
                Number(
                    element.dataset.created
                );


            const timeElement =
                element.querySelector(
                    ".kds-elapsed-time"
                );


            if (
                !timeElement
            ) {

                return;

            }


            timeElement.textContent =
                formatElapsedTime(
                    timestamp
                );


            const elapsedSeconds =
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
                elapsedSeconds >= 1800
            ) {

                element.classList.add(
                    "danger"
                );

            }

            else if (
                elapsedSeconds >= 900
            ) {

                element.classList.add(
                    "warning"
                );

            }

        }
    );

}


/* =========================================================
   CLOCK
   ========================================================= */

function updateKdsClock() {

    const clock =
        document.getElementById(
            "kdsClock"
        );


    if (
        !clock
    ) {

        return;

    }


    const now =
        new Date();


    clock.textContent =
        now.toLocaleTimeString(
            [],
            {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            }
        );

}


/* =========================================================
   SOUND
   ========================================================= */

function toggleKitchenSound() {

    kitchenSoundEnabled =
        !kitchenSoundEnabled;


    updateKitchenSoundButton();


    if (
        kitchenSoundEnabled
    ) {

        playKitchenNotification();

    }

}


/* =========================================================
   UPDATE SOUND BUTTON
   ========================================================= */

function updateKitchenSoundButton() {

    const button =
        document.getElementById(
            "btnKitchenSound"
        );


    if (
        !button
    ) {

        return;

    }


    button.textContent =
        kitchenSoundEnabled
            ? "🔔"
            : "🔕";


    button.title =
        kitchenSoundEnabled
            ? "Kitchen notification sound: ON"
            : "Kitchen notification sound: OFF";

}


/* =========================================================
   KITCHEN NOTIFICATION SOUND
   ========================================================= */

function playKitchenNotification() {

    if (
        !kitchenSoundEnabled
    ) {

        return;

    }


    try {

        if (
            !kitchenAudioContext
        ) {

            const AudioContext =
                window.AudioContext ||
                window.webkitAudioContext;


            if (
                !AudioContext
            ) {

                return;

            }


            kitchenAudioContext =
                new AudioContext();

        }


        if (
            kitchenAudioContext.state ===
            "suspended"
        ) {

            kitchenAudioContext
                .resume()
                .catch(
                    function () {}
                );

        }


        const now =
            kitchenAudioContext.currentTime;


        const oscillator =
            kitchenAudioContext
                .createOscillator();


        const gain =
            kitchenAudioContext
                .createGain();


        oscillator.type =
            "sine";


        oscillator.frequency.setValueAtTime(
            660,
            now
        );


        oscillator.frequency.setValueAtTime(
            880,
            now + 0.12
        );


        gain.gain.setValueAtTime(
            0.0001,
            now
        );


        gain.gain.exponentialRampToValueAtTime(
            0.15,
            now + 0.02
        );


        gain.gain.exponentialRampToValueAtTime(
            0.0001,
            now + 0.35
        );


        oscillator.connect(
            gain
        );


        gain.connect(
            kitchenAudioContext.destination
        );


        oscillator.start(
            now
        );


        oscillator.stop(
            now + 0.35
        );

    } catch (error) {

        console.warn(
            "Kitchen sound unavailable:",
            error
        );

    }

}


/* =========================================================
   FULLSCREEN
   ========================================================= */

async function toggleKdsFullscreen() {

    try {

        if (
            !document.fullscreenElement
        ) {

            if (
                document.documentElement
                    .requestFullscreen
            ) {

                await document
                    .documentElement
                    .requestFullscreen();

            }

        } else {

            if (
                document.exitFullscreen
            ) {

                await document
                    .exitFullscreen();

            }

        }

    } catch (error) {

        console.warn(
            "Fullscreen unavailable:",
            error
        );

    }

}


/* =========================================================
   ALERT
   ========================================================= */

function showKdsAlert(
    message,
    type = "success"
) {

    const alertBox =
        document.getElementById(
            "kdsAlert"
        );


    if (
        !alertBox
    ) {

        console.warn(
            "KDS Alert:",
            message
        );

        return;

    }


    alertBox.hidden =
        false;


    alertBox.className =
        `kds-alert ${type}`;


    alertBox.textContent =
        message;


    window.clearTimeout(
        showKdsAlert.timeout
    );


    showKdsAlert.timeout =
        window.setTimeout(
            function () {

                alertBox.hidden =
                    true;

            },
            3500
        );

}


/* =========================================================
   ICONS
   ========================================================= */

function getOrderTypeIcon(
    type
) {

    switch (
        normalizeOrderType(
            type
        )
    ) {

        case "Dine-in":

            return "🍽️";


        case "Takeout":

            return "🥡";


        case "Delivery":

            return "🛵";


        case "Online":

            return "🌐";


        default:

            return "📋";

    }

}


/* =========================================================
   HTML ESCAPING
   ========================================================= */

function escapeHtml(
    value
) {

    return String(
        value ?? ""
    )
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


function escapeAttribute(
    value
) {

    return escapeHtml(
        value
    );

}


/* =========================================================
   DOM HELPER
   ========================================================= */

function setElementText(
    id,
    value
) {

    const element =
        document.getElementById(
            id
        );


    if (
        element
    ) {

        element.textContent =
            String(
                value
            );

    }

}


/* =========================================================
   GLOBAL API
   ========================================================= */

window.initializeKitchenDisplay =
    initializeKitchenDisplay;

window.loadKitchenOrders =
    loadKitchenOrders;

window.updateKitchenOrderStatus =
    updateKitchenOrderStatus;

window.renderKitchenOrders =
    renderKitchenOrders;

window.toggleKitchenSound =
    toggleKitchenSound;

window.toggleKdsFullscreen =
    toggleKdsFullscreen;


/* =========================================================
   AUTO INITIALIZE
   ========================================================= */

if (
    document.readyState ===
    "loading"
) {

    document.addEventListener(
        "DOMContentLoaded",
        initializeKitchenDisplay
    );

} else {

    initializeKitchenDisplay();

}
