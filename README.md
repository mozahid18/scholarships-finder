## How Adaption Is Used

- **SDK:** Official `adaption` Python SDK with `ADAPTION_API_KEY` loaded from `.env`.
- **Responses API:** `client.responses.create()` powers both initial Deep Search and follow-up chat.
- **Model:** `qwen3.5-397b` — selected for fast, structured, concise scholarship responses.
- **Adaption Hosted Tool:** `tools=[{"type": "web_search"}]` is enabled on every request so the AI can retrieve current deadlines and official scholarship links.
- **Conversation Memory:** Follow-up messages send the user's form profile (Field of Study, Study Level, Preferred Country), the initial API response, and prior conversation history to Adaption, ensuring context-aware answers.
- **Why Adaption:** Unified Responses API, hosted tools, and secure API key management with simple Flask integration.

## Setup Instructions

1. **Clone the repository**
   ```bash
   git clone https://github.com/mozahid18/scholarships-finder.git
   cd scholarship-chatbot
