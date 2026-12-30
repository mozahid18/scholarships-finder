(() => {
  "use strict";

  const chatBox = document.getElementById("chat-box");
  const chatForm = document.getElementById("chat-form");
  const userInput = document.getElementById("user-input");
  const sendBtn = document.getElementById("send-btn");

  // marked কনফিগারেশন (v12 API)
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

  // CDN ফেইল করলে নিরাপদ fallback Markdown রেন্ডারার
  function fallbackMarkdownToHtml(text) {
    let html = escapeHtml(text);

    // Fenced code blocks
    html = html.replace(/```([\s\S]*?)```/g, "<pre><code>$1</code></pre>");
    // Inline code
    html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    // Bold
    html = html.replace(/\*\*([^\n*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/__([^\n_]+)__/g, "<strong>$1</strong>");
    // Links (only http/https to stay safe)
    html = html.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    // Bullet lines
    html = html.replace(/^\s*[*\-•]\s+(.+)$/gm, "• $1");
    // Line breaks
    html = html.replace(/\n/g, "<br>");

    return html;
  }

  // লিংকগুলোর target/rel নিরাপদ করা ও unsafe protocol ব্লক করা
  function hardenLinks(container) {
    const links = container.querySelectorAll("a[href]");
    links.forEach((link) => {
      const href = (link.getAttribute("href") || "").trim();
      if (!/^(https?:|mailto:|tel:|\/|#)/i.test(href)) {
        link.removeAttribute("href");
        return;
      }
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    });
  }

  function renderMarkdown(text) {
    const rawText = String(text || "");

    // marked + DOMPurify থাকলে সেটাই প্রোডাকশন স্ট্যান্ডার্ড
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
        return temp;
      } catch (err) {
        console.error("Markdown render error, using fallback:", err);
      }
    }

    // Fallback
    const temp = document.createElement("div");
    temp.innerHTML = fallbackMarkdownToHtml(rawText);
    hardenLinks(temp);
    return temp;
  }

  function appendMessage(sender, text) {
    const messageDiv = document.createElement("div");
    messageDiv.className = `message ${sender}-message`;

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (sender === "bot") {
      const rendered = renderMarkdown(text);
      while (rendered.firstChild) {
        bubble.appendChild(rendered.firstChild);
      }
    } else {
      // User message সবসময় plain text (HTML/Markdown ইনজেকশন ঠেকাতে)
      bubble.textContent = String(text || "");
    }

    messageDiv.appendChild(bubble);
    chatBox.appendChild(messageDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
  }

  chatForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const message = userInput.value.trim();
    if (!message) return;

    appendMessage("user", message);
    userInput.value = "";
    userInput.disabled = true;
    sendBtn.disabled = true;
    sendBtn.textContent = "Sending...";

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });

      let data = {};
      try {
        data = await response.json();
      } catch (_) {
        data = { error: "Invalid server response." };
      }

      if (!response.ok) {
        appendMessage("bot", "⚠️ " + (data.error || "Something went wrong."));
      } else {
        appendMessage("bot", data.reply || "No response received.");
      }
    } catch (error) {
      appendMessage(
        "bot",
        "⚠️ Network error. Please check your connection and try again."
      );
    } finally {
      userInput.disabled = false;
      sendBtn.disabled = false;
      sendBtn.textContent = "Send";
      userInput.focus();
    }
  });
})();
