/* BizAgent minimal staff order dashboard. Uses text-safe DOM updates only. */
(function () {
    "use strict";

    var NEXT_STATUS = {
        NEW: "PREPARING",
        PREPARING: "READY",
        READY: "COMPLETED"
    };

    var listEl = document.getElementById("orders-list");
    var statusEl = document.getElementById("staff-status");
    var refreshBtn = document.getElementById("refresh-orders");

    if (!listEl) { return; }

    function setBanner(text) {
        if (statusEl) {
            statusEl.textContent = text || "";
        }
    }

    function formatCurrency(amount) {
        return typeof amount === "number" ? "$" + amount.toFixed(2) : "$0.00";
    }

    function formatCustomer(fulfillment) {
        if (!fulfillment) { return "No customer details"; }
        var parts = [];
        if (fulfillment.customerName) { parts.push(fulfillment.customerName); }
        if (fulfillment.orderType === "pickup") {
            if (fulfillment.pickupTime) {
                parts.push("Pickup time: " + fulfillment.pickupTime);
            }
        } else if (fulfillment.orderType === "delivery") {
            if (fulfillment.phone) { parts.push(fulfillment.phone); }
            var addr = [fulfillment.address, fulfillment.apartmentUnit]
                .filter(Boolean)
                .join(", ");
            if (addr) { parts.push(addr); }
            if (fulfillment.deliveryInstructions) {
                parts.push("Note: " + fulfillment.deliveryInstructions);
            }
        }
        return parts.join(" • ") || "No customer details";
    }

    function formatCustomizations(customizations) {
        if (!customizations || typeof customizations !== "object") { return ""; }
        var entries = Object.keys(customizations).map(function (k) {
            return k + ": " + customizations[k];
        });
        return entries.length ? " (" + entries.join(", ") + ")" : "";
    }

    function createOrderCard(order) {
        var card = document.createElement("article");
        card.className = "order-card";

        var header = document.createElement("div");
        header.className = "order-card-header";

        var idEl = document.createElement("h3");
        idEl.className = "order-id";
        idEl.textContent = "Order " + order.orderId;

        var badge = document.createElement("span");
        badge.className = "order-badge order-badge-" + (order.status || "NEW").toLowerCase();
        badge.textContent = order.status || "NEW";

        header.appendChild(idEl);
        header.appendChild(badge);
        card.appendChild(header);

        var meta = document.createElement("p");
        meta.className = "order-meta";
        var typeLabel = order.fulfillment && order.fulfillment.orderType
            ? order.fulfillment.orderType.toUpperCase()
            : "UNKNOWN";
        var timeLabel = order.timestamp
            ? new Date(order.timestamp).toLocaleString()
            : "";
        meta.textContent = typeLabel + (timeLabel ? " • " + timeLabel : "");
        card.appendChild(meta);

        var customerEl = document.createElement("p");
        customerEl.className = "order-customer";
        customerEl.textContent = formatCustomer(order.fulfillment);
        card.appendChild(customerEl);

        var itemsList = document.createElement("ul");
        itemsList.className = "order-items";
        (order.items || []).forEach(function (item) {
            var li = document.createElement("li");
            li.textContent =
                item.quantity +
                "× " +
                item.name +
                formatCustomizations(item.customizations) +
                " — " +
                formatCurrency(item.lineTotal);
            itemsList.appendChild(li);
        });
        card.appendChild(itemsList);

        var footer = document.createElement("div");
        footer.className = "order-card-footer";

        var totalEl = document.createElement("p");
        totalEl.className = "order-total";
        var totalAmount = order.totals ? order.totals.total : 0;
        totalEl.textContent = "Total: " + formatCurrency(totalAmount);
        footer.appendChild(totalEl);

        var nextStatus = NEXT_STATUS[order.status];
        if (nextStatus) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn btn-primary";
            btn.textContent = "Move to " + nextStatus;
            btn.addEventListener("click", function () {
                btn.disabled = true;
                updateStatus(order.orderId, nextStatus, btn);
            });
            footer.appendChild(btn);
        } else {
            var doneLabel = document.createElement("span");
            doneLabel.className = "order-done";
            doneLabel.textContent = "Order Completed";
            footer.appendChild(doneLabel);
        }

        card.appendChild(footer);
        return card;
    }

    function renderOrders(orders) {
        listEl.textContent = "";
        if (!orders || orders.length === 0) {
            var empty = document.createElement("p");
            empty.className = "orders-empty";
            empty.textContent = "No confirmed orders yet.";
            listEl.appendChild(empty);
            return;
        }
        orders.forEach(function (order) {
            listEl.appendChild(createOrderCard(order));
        });
    }

    function loadOrders() {
        setBanner("Loading orders...");
        fetch("/api/orders")
            .then(function (res) {
                if (!res.ok) { throw new Error("Failed to load orders."); }
                return res.json();
            })
            .then(function (data) {
                setBanner("");
                renderOrders(data.orders || []);
            })
            .catch(function () {
                setBanner("Unable to load orders right now.");
            });
    }

    function updateStatus(orderId, nextStatus, btn) {
        fetch("/api/orders/" + encodeURIComponent(orderId) + "/status", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: nextStatus })
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    if (!res.ok) {
                        throw new Error(data.error || "Update failed.");
                    }
                    return data;
                });
            })
            .then(function () {
                setBanner("Updated order " + orderId + " to " + nextStatus + ".");
                loadOrders();
            })
            .catch(function (err) {
                setBanner(err.message || "Unable to update order status.");
                if (btn) { btn.disabled = false; }
            });
    }

    if (refreshBtn) {
        refreshBtn.addEventListener("click", loadOrders);
    }

    loadOrders();
})();
