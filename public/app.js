/* BizAgent chat widget. No API calls: every reply is the fixed mock message below. */
(function () {
    "use strict";

    var MOCK_REPLY = "Hi! I’m BizAgent. My AI brain isn’t connected yet.";
    var REPLY_DELAY_MS = 600;

    var widget = document.getElementById("chat-widget");
    if (!widget) { return; }

    var windowEl = document.getElementById("chat-window");
    var toggle = widget.querySelector(".chat-toggle");
    var closeBtn = widget.querySelector(".chat-close");
    var log = widget.querySelector(".chat-log");
    var form = widget.querySelector(".chat-form");
    var input = widget.querySelector(".chat-input");
    var emptyHint = widget.querySelector(".chat-empty");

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

    function addMessage(text, sender) {
        if (emptyHint) {
            emptyHint.remove();
            emptyHint = null;
        }
        var bubble = document.createElement("div");
        bubble.className = "msg msg-" + sender;
        bubble.textContent = text; // textContent keeps user input as plain text
        log.appendChild(bubble);
        log.scrollTop = log.scrollHeight;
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
        if (!text) { return; }

        addMessage(text, "user");
        input.value = "";

        window.setTimeout(function () {
            addMessage(MOCK_REPLY, "bot");
        }, REPLY_DELAY_MS);
    });
})();