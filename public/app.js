/* BizAgent chat widget: sends messages to POST /api/chat with recent history. */
(function () {
    "use strict";

    var MAX_HISTORY = 20;
    var NETWORK_ERROR_MSG = "Unable to reach the server. Please check your connection and try again.";
    var FALLBACK_ERROR_MSG = "Sorry, something went wrong. Please try again.";

    var widget = document.getElementById("chat-widget");
    if (!widget) { return; }

    var windowEl = document.getElementById("chat-window");
    var toggle = widget.querySelector(".chat-toggle");
    var closeBtn = widget.querySelector(".chat-close");
    var log = widget.querySelector(".chat-log");
    var form = widget.querySelector(".chat-form");
    var input = widget.querySelector(".chat-input");
    var sendBtn = widget.querySelector(".chat-send");
    var emptyHint = widget.querySelector(".chat-empty");

    var conversationHistory = [];
    var sessionId = null;
    var isSending = false;

    function isOpen() {
        return widget.classList.contains("is-open");
    }

    function setOpen(open) {
        widget.classList.toggle("is-open", open);
        windowEl.setAttribute("aria-hidden", open ? "false" : "true");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.setAttribute("aria-label", open ? "Close chat" : "Open chat");

        if (open) {
            input.focus();
        } else if (windowEl.contains(document.activeElement)) {
            toggle.focus();
        }
    }

    function clearEmptyHint() {
        if (emptyHint) {
            emptyHint.remove();
            emptyHint = null;
        }
    }

    function addMessage(text, sender) {
        clearEmptyHint();
        var bubble = document.createElement("div");
        bubble.className = "msg msg-" + sender;
        bubble.textContent = text; // textContent keeps user input as plain text
        log.appendChild(bubble);
        log.scrollTop = log.scrollHeight;
        return bubble;
    }

    function showTypingIndicator() {
        clearEmptyHint();
        var indicator = document.createElement("div");
        indicator.className = "msg msg-bot msg-typing";
        indicator.setAttribute("aria-live", "polite");
        indicator.textContent = "Typing...";
        log.appendChild(indicator);
        log.scrollTop = log.scrollHeight;
        return indicator;
    }

    function removeTypingIndicator(indicator) {
        if (indicator && indicator.parentNode) {
            indicator.parentNode.removeChild(indicator);
        }
    }

    function setSendingState(sending) {
        isSending = sending;
        if (sendBtn) {
            sendBtn.disabled = sending;
        }
    }

    toggle.addEventListener("click", function () {
        setOpen(!isOpen());
    });

    closeBtn.addEventListener("click", function () {
        setOpen(false);
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && isOpen()) {
            setOpen(false);
        }
    });

    form.addEventListener("submit", function (event) {
        event.preventDefault();
        var text = input.value.trim();
        if (!text || isSending) { return; }

        addMessage(text, "user");
        input.value = "";
        setSendingState(true);

        var typingEl = showTypingIndicator();
        var recentHistory = conversationHistory.slice(-MAX_HISTORY);

        fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                message: text,
                conversationHistory: recentHistory,
                sessionId: sessionId
            })
        })
            .then(function (response) {
                return response.json().catch(function () {
                    return {};
                }).then(function (data) {
                    return { ok: response.ok, data: data };
                });
            })
            .then(function (result) {
                removeTypingIndicator(typingEl);

                if (result.ok && result.data && typeof result.data.reply === "string") {
                    if (typeof result.data.sessionId === "string") {
                        sessionId = result.data.sessionId;
                    }
                    addMessage(result.data.reply, "bot");
                    conversationHistory.push(
                        { role: "user", content: text },
                        { role: "assistant", content: result.data.reply }
                    );
                    if (conversationHistory.length > MAX_HISTORY) {
                        conversationHistory = conversationHistory.slice(-MAX_HISTORY);
                    }
                } else {
                    var errText = (result.data && result.data.error) || FALLBACK_ERROR_MSG;
                    addMessage(errText, "bot");
                }
            })
            .catch(function () {
                removeTypingIndicator(typingEl);
                addMessage(NETWORK_ERROR_MSG, "bot");
            })
            .finally(function () {
                setSendingState(false);
                input.focus();
            });
    });
})();
