import os
from flask import Flask, jsonify, render_template, request
from dotenv import load_dotenv
from adaption import Adaption

# .env ফাইল থেকে API Key লোড করা
load_dotenv()

app = Flask(__name__)

API_KEY = os.getenv("ADAPTION_API_KEY")
client = Adaption(api_key=API_KEY) if API_KEY else None

SYSTEM_INSTRUCTIONS = (
    "You are a helpful Scholarship Advisor chatbot. "
    "Guide the user to provide three details: 1) Field of Study, "
    "2) Study Level (Bachelor's, Master's, or PhD), and 3) Preferred Country. "
    "If all three are given, suggest relevant scholarships with eligibility, "
    "benefits, deadlines, and official links in concise bullet points. "
    "If any detail is missing, politely ask for it."
)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/chat", methods=["POST"])
def chat():
    if not client:
        return jsonify({
            "error": "Server configuration error: ADAPTION_API_KEY is missing in .env file."
        }), 500

    data = request.get_json(silent=True) or {}
    user_message = str(data.get("message", "")).strip()

    if not user_message:
        return jsonify({"error": "Message cannot be empty."}), 400

    if len(user_message) > 1000:
        return jsonify({"error": "Message is too long (max 1000 characters)."}), 400

    try:
        response = client.responses.create(
            model="qwen3.5-397b",
            instructions=SYSTEM_INSTRUCTIONS,
            input=user_message,
        )
        reply = getattr(response, "output_text", None)
        if not reply:
            reply = "Sorry, I could not generate a response. Please try again."

        return jsonify({"reply": reply}), 200

    except Exception as exc:
        app.logger.error("Adaption API error: %s", exc)
        return jsonify({
            "error": "Failed to get response from Adaption API. Please try again later."
        }), 500


if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
