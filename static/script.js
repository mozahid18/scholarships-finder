(() => {
  "use strict";

  // DOM Elements
  const welcomeScreen = document.getElementById("welcome-screen");
  const formScreen = document.getElementById("form-screen");
  const chatScreen = document.getElementById("chat-screen");

  const searchForm = document.getElementById("search-form");
  const fieldInput = document.getElementById("field-input");
  const levelSelect = document.getElementById("level-select");
  const countryInput = document.getElementById("country-input");
  const formError = document.getElementById("form-error");

  const contextField = document.getElementById("ctx-field");
  const contextLevel = document.getElementById("ctx-level");
  const contextCountry = document.getElementById("ctx-country");

  const chatBox = document.getElementById("chat-box");
  const chatForm = document.getElementById("chat-form");
  const userInput = document.getElementById("user-input");
  const sendBtn = document.getElementById("send-btn");
  const editProfileBtn = document.getElementById("edit-profile-btn");
  const quickChips = document.querySelectorAll(".chip-btn");

  // App State
  const state = {
    formData: { field: "", level: "", country: "" },
    initialResponse: "",
    history: [],
    isLoading: false,
    welcomeDismissed: false,
  };

  // =========================
  // Marked Config + Markdown
  // =========================
  if (window.marked && typeof window.marked.setOptions === "function") {
    window.marked.setOptions({
      gfm: true,
      breaks: true,
    });
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function fallbackMarkdownToHtml(text) {
    let html = escapeHtml(text);
    html = html.replace(/```([\s\S]*?)```/g, "<pre><code>$1</code></pre>");
    html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^\n*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/__([^\n_]+)__/g, "<strong>$1</strong>");
    html = html.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    html = html.replace(/^\s*[*\-•]\s+(.+)$/gm, "• $1");
    html = html.replace(/\n/g, "<br>");
    return html;
  }

  function hardenLinks(container) {
    container.querySelectorAll("a[href]").forEach((link) => {
      const href = (link.getAttribute("href") || "").trim();
      if (!/^(https?:|mailto:|tel:|\/|#)/i.test(href)) {
        link.removeAttribute("href");
        return;
      }
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    });
  }

  function renderMarkdownToFragment(text) {
    const rawText = String(text || "");

    if (
      window.marked &&
      typeof window.marked.parse === "function" &&
      window.DOMPurify &&
      typeof window.DOMPurify.sanitize === "function"
    ) {
      try {
        const rawHtml = window.marked.parse(rawText);
        const cleanHtml = window.DOMPurify.sanitize(rawHtml, {
          ALLOWED_TAGS: [
            "p", "br", "strong", "b", "em", "i", "u", "s", "del",
            "ul", "ol", "li",
            "h1", "h2", "h3", "h4", "h5", "h6",
            "blockquote", "code", "pre", "hr",
            "a", "table", "thead", "tbody", "tr", "th", "td"
          ],
          ALLOWED_ATTR: ["href", "title", "target", "rel", "class"],
          ALLOW_DATA_ATTR: false,
        });
        const temp = document.createElement("div");
        temp.innerHTML = cleanHtml;
        hardenLinks(temp);
        const frag = document.createDocumentFragment();
        while (temp.firstChild) frag.appendChild(temp.firstChild);
        return frag;
      } catch (err) {
        console.error("Markdown render error, using fallback:", err);
      }
    }

    const temp = document.createElement("div");
    temp.innerHTML = fallbackMarkdownToHtml(rawText);
    hardenLinks(temp);
    const frag = document.createDocumentFragment();
    while (temp.firstChild) frag.appendChild(temp.firstChild);
    return frag;
  }

  // =========================
  // Robust API Response Parser
  // =========================
  async function parseApiResponse(response) {
    const text = await response.text();

    if (!text || !text.trim()) {
      return {
        ok: false,
        data: { error: `Empty response from server (HTTP ${response.status}).` },
      };
    }

    try {
      const parsed = JSON.parse(text);
      return { ok: response.ok, data: parsed || {} };
    } catch (_) {
      const snippet = text.replace(/\s+/g, " ").trim().slice(0, 120);
      return {
        ok: false,
        data: {
          error: `Server error (HTTP ${response.status})${snippet ? `: ${snippet}` : ""}`,
        },
      };
    }
  }

  // =========================
  // Screen Navigation
  // =========================
  function showScreen(targetScreen) {
    [welcomeScreen, formScreen, chatScreen].forEach((scr) => {
      scr.classList.toggle("active", scr === targetScreen);
    });
  }

  function goToFormScreen() {
    if (state.welcomeDismissed) return;
    state.welcomeDismissed = true;
    showScreen(formScreen);
  }

  // Welcome Auto-Transition after 5s if user does not tap
  const WELCOME_AUTO_DELAY_MS = 5000;
  let welcomeTimer = window.setTimeout(goToFormScreen, WELCOME_AUTO_DELAY_MS);

  function handleWelcomeDismiss() {
    window.clearTimeout(welcomeTimer);
    goToFormScreen();
  }

  welcomeScreen.addEventListener("click", handleWelcomeDismiss);
  welcomeScreen.addEventListener("touchstart", handleWelcomeDismiss, { passive: true });

  // =========================
  // Chat Rendering & Scroll Control
  // =========================
  function scrollChatToBottom() {
    chatBox.scrollTop = chatBox.scrollHeight;
  }

  function appendMessage(sender, text, options = {}) {
    const scrollToBottom =
      typeof options.scrollToBottom === "boolean"
        ? options.scrollToBottom
        : sender === "user";

    const messageDiv = document.createElement("div");
    messageDiv.className = `message ${sender}-message`;

    const avatar = document.createElement("div");
    avatar.className = "msg-avatar";
    const icon = document.createElement("i");
    icon.className = sender === "bot" ? "fa-solid fa-robot" : "fa-solid fa-user";
    avatar.appendChild(icon);

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (sender === "bot") {
      bubble.appendChild(renderMarkdownToFragment(text));
    } else {
      bubble.textContent = String(text || "");
    }

    messageDiv.appendChild(avatar);
    messageDiv.appendChild(bubble);
    chatBox.appendChild(messageDiv);

    if (scrollToBottom) {
      scrollChatToBottom();
    }
  }

  function showThinking(label = "AI is searching with live web data...") {
    removeThinking();

    const messageDiv = document.createElement("div");
    messageDiv.id = "ai-thinking-indicator";
    messageDiv.className = "message bot-message thinking-message";

    const avatar = document.createElement("div");
    avatar.className = "msg-avatar";
    avatar.innerHTML = '<i class="fa-solid fa-robot"></i>';

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    const orb = document.createElement("div");
    orb.className = "ai-orb";

    const content = document.createElement("div");
    content.className = "thinking-content";

    const labelEl = document.createElement("div");
    labelEl.className = "thinking-label";
    labelEl.textContent = label;

    const dots = document.createElement("div");
    dots.className = "typing-dots";
    dots.innerHTML = "<span></span><span></span><span></span>";

    content.appendChild(labelEl);
    content.appendChild(dots);

    bubble.appendChild(orb);
    bubble.appendChild(content);

    messageDiv.appendChild(avatar);
    messageDiv.appendChild(bubble);
    chatBox.appendChild(messageDiv);
    scrollChatToBottom();
  }

  function removeThinking() {
    const existing = document.getElementById("ai-thinking-indicator");
    if (existing) existing.remove();
  }

  function replaceThinkingWithBotMessage(text) {
    const thinkingEl = document.getElementById("ai-thinking-indicator");

    if (!thinkingEl) {
      appendMessage("bot", text, { scrollToBottom: false });
      return;
    }

    const prevScrollTop = chatBox.scrollTop;

    thinkingEl.id = "";
    thinkingEl.classList.remove("thinking-message");
    thinkingEl.classList.add("bot-message");

    let avatar = thinkingEl.querySelector(".msg-avatar");
    if (!avatar) {
      avatar = document.createElement("div");
      avatar.className = "msg-avatar";
      thinkingEl.prepend(avatar);
    }
    avatar.innerHTML = '<i class="fa-solid fa-robot"></i>';

    let bubble = thinkingEl.querySelector(".bubble");
    if (!bubble) {
      bubble = document.createElement("div");
      bubble.className = "bubble";
      thinkingEl.appendChild(bubble);
    }

    bubble.innerHTML = "";
    bubble.appendChild(renderMarkdownToFragment(text));

    chatBox.scrollTop = prevScrollTop;
  }

  function updateContextBar() {
    const { field, level, country } = state.formData;
    contextField.innerHTML = `<i class="fa-solid fa-book-open"></i> ${escapeHtml(field)}`;
    contextLevel.innerHTML = `<i class="fa-solid fa-layer-group"></i> ${escapeHtml(level)}`;
    contextCountry.innerHTML = `<i class="fa-solid fa-earth-americas"></i> ${escapeHtml(country)}`;
  }

  function setChatInputEnabled(enabled) {
    userInput.disabled = !enabled;
    sendBtn.disabled = !enabled;
    quickChips.forEach((chip) => {
      chip.disabled = !enabled;
    });
  }

  // =========================
  // Form Validation & Deep Search
  // =========================
  function clearFieldInvalid() {
    [fieldInput, levelSelect, countryInput].forEach((el) => {
      el.classList.remove("input-invalid");
    });
    formError.textContent = "";
  }

  [fieldInput, levelSelect, countryInput].forEach((el) => {
    el.addEventListener("input", () => {
      el.classList.remove("input-invalid");
      if (formError.textContent) formError.textContent = "";
    });
    el.addEventListener("change", () => {
      el.classList.remove("input-invalid");
    });
  });

  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.isLoading) return;

    clearFieldInvalid();

    const field = fieldInput.value.trim();
    const level = levelSelect.value.trim();
    const country = countryInput.value.trim();

    let hasError = false;
    if (!field) {
      fieldInput.classList.add("input-invalid");
      hasError = true;
    }
    if (!level) {
      levelSelect.classList.add("input-invalid");
      hasError = true;
    }
    if (!country) {
      countryInput.classList.add("input-invalid");
      hasError = true;
    }

    if (hasError) {
      formError.innerHTML =
        '<i class="fa-solid fa-circle-exclamation"></i> Please fill in all three fields to continue.';
      return;
    }

    await startDeepSearch({ field, level, country });
  });

  async function startDeepSearch(formData) {
    state.formData = { ...formData };
    state.history = [];
    state.initialResponse = "";
    state.isLoading = true;

    updateContextBar();
    chatBox.innerHTML = "";
    showScreen(chatScreen);

    const initialQueryText = `Find scholarships for ${formData.level} in ${formData.field} in ${formData.country}`;
    appendMessage("user", initialQueryText);
    showThinking("Deep searching live scholarships with Adaption AI...");
    setChatInputEnabled(false);
    editProfileBtn.disabled = true;

    let searchSucceeded = false;

    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const { ok, data } = await parseApiResponse(response);

      if (!ok) {
        replaceThinkingWithBotMessage(
          "⚠️ " +
            (data.error || "Deep search failed.") +
            "\n\nTap the **settings icon (top-right)** to edit your profile and try again."
        );
      } else {
        const reply = data.reply || "No scholarship recommendations received.";
        replaceThinkingWithBotMessage(reply);
        state.initialResponse = reply;
        state.history = [
          { role: "user", content: initialQueryText },
          { role: "assistant", content: reply },
        ];
        searchSucceeded = true;
      }
    } catch (err) {
      replaceThinkingWithBotMessage(
        "⚠️ Network error. Please check your connection and try again.\n\nTap the **settings icon (top-right)** to edit your profile and retry."
      );
    } finally {
      state.isLoading = false;
      editProfileBtn.disabled = false;
      setChatInputEnabled(searchSucceeded);
    }
  }

  // =========================
  // Follow-up Chat (Context Aware)
  // =========================
  async function sendFollowUp(rawMessage) {
    const message = String(rawMessage || "").trim();

    if (!message || state.isLoading || !state.initialResponse) return;

    state.isLoading = true;
    appendMessage("user", message);
    userInput.value = "";
    setChatInputEnabled(false);
    editProfileBtn.disabled = true;
    showThinking("Thinking with your profile & previous results...");

    try {
      const payload = {
        message,
        form_data: state.formData,
        initial_response: state.initialResponse,
        history: state.history,
      };

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const { ok, data } = await parseApiResponse(response);

      if (!ok) {
        replaceThinkingWithBotMessage(
          "⚠️ " + (data.error || "Something went wrong.")
        );
      } else {
        const reply = data.reply || "No response received.";
        replaceThinkingWithBotMessage(reply);
        state.history.push({ role: "user", content: message });
        state.history.push({ role: "assistant", content: reply });
      }
    } catch (err) {
      replaceThinkingWithBotMessage(
        "⚠️ Network error. Please check your connection and try again."
      );
    } finally {
      state.isLoading = false;
      editProfileBtn.disabled = false;
      setChatInputEnabled(true);
    }
  }

  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    sendFollowUp(userInput.value);
  });

  quickChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const question = chip.getAttribute("data-question");
      if (question) sendFollowUp(question);
    });
  });

  editProfileBtn.addEventListener("click", () => {
    if (state.isLoading) return;
    showScreen(formScreen);
  });
})();
