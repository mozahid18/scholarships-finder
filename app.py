import os
from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import HTTPException
from dotenv import load_dotenv
from adaption import Adaption

try:
    from pydantic import ValidationError as PydanticValidationError
    _SCHEMA_ERRORS = (TypeError, ValueError, PydanticValidationError)
except Exception:  # pragma: no cover
    _SCHEMA_ERRORS = (TypeError, ValueError)

load_dotenv()

app = Flask(__name__)

API_KEY = os.getenv("ADAPTION_API_KEY")
client = Adaption(api_key=API_KEY) if API_KEY else None

MODEL_NAME = "qwen3.5-397b"

# দ্রুত web_search; SDK সাপোর্ট না করলে সাধারণ web_search fallback হবে
ADAPTION_TOOLS_LOW = [{"type": "web_search", "search_context_size": "low"}]
ADAPTION_TOOLS_BASIC = [{"type": "web_search"}]

BASE_INSTRUCTIONS = (
    "You are an expert Scholarship Advisor AI. "
    "Provide accurate, concise, well-structured answers in Markdown using bullet points. "
    "When relevant, include eligibility, benefits, application deadlines, and official links. "
    "Use live web search when up-to-date deadlines or links are needed, and always remind "
    "the user to verify final details on official websites."
)

VALID_LEVELS = {"Bachelor's", "Master's", "PhD"}


def _clean_text(value, max_len=1000):
    if not isinstance(value, str):
        return ""
    cleaned = value.strip()
    if len(cleaned) > max_len:
        return cleaned[:max_len]
    return cleaned


def _extract_output_text(response):
    text = getattr(response, "output_text", None)
    if text and str(text).strip():
        return str(text).strip()

    output_items = getattr(response, "output", None) or []
    parts = []
    for item in output_items:
        content = getattr(item, "content", None)
        if isinstance(content, list):
            for block in content:
                block_text = getattr(block, "text", None)
                if block_text:
                    parts.append(str(block_text))
        elif getattr(item, "text", None):
            parts.append(str(item.text))
    return "\n".join(parts).strip()


def _call_adaption(instructions, input_payload):
    if not client:
        raise RuntimeError("ADAPTION_API_KEY missing")

    try:
        return client.responses.create(
            model=MODEL_NAME,
            instructions=instructions,
            input=input_payload,
            tools=ADAPTION_TOOLS_LOW,
        )
    except _SCHEMA_ERRORS:
        # কোনো SDK ভার্সনে search_context_size সাপোর্ট না করলে সাধারণ টুলে fallback
        return client.responses.create(
            model=MODEL_NAME,
            instructions=instructions,
            input=input_payload,
            tools=ADAPTION_TOOLS_BASIC,
        )


@app.errorhandler(Exception)
def handle_uncaught_exception(error):
    if isinstance(error, HTTPException):
        if request.path.startswith("/api/") or request.path == "/chat":
            return jsonify({"error": error.description or error.name}), error.code
        return error

    app.logger.exception("Unhandled error: %s", error)
    if request.path.startswith("/api/") or request.path == "/chat":
        return jsonify({"error": "Internal server error."}), 500
    return "Internal server error.", 500


@app.route("/favicon.ico")
def favicon():
    return ("", 204)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/search", methods=["POST"])
def api_search():
    if not client:
        return jsonify({
            "error": "Server configuration error: ADAPTION_API_KEY is missing."
        }), 500

    data = request.get_json(silent=True) or {}
    field = _clean_text(data.get("field"), 120)
    level = _clean_text(data.get("level"), 40)
    country = _clean_text(data.get("country"), 100)

    if not field or not level or not country:
        return jsonify({
            "error": "Please provide Field of Study, Study Level, and Preferred Country."
        }), 400

    if level not in VALID_LEVELS:
        return jsonify({
            "error": "Study Level must be Bachelor's, Master's, or PhD."
        }), 400

    prompt = (
        f"Find 4 to 5 relevant real scholarships for a student with this profile:\n"
        f"- Field of Study: {field}\n"
        f"- Study Level: {level}\n"
        f"- Preferred Country: {country}\n\n"
        "For each scholarship provide:\n"
        "1. Scholarship name\n"
        "2. Eligibility\n"
        "3. Benefits\n"
        "4. Application deadline\n"
        "5. Official link\n"
        "Keep the answer concise and formatted in Markdown."
    )

    instructions = (
        f"{BASE_INSTRUCTIONS}\n\n"
        f"Active Student Profile:\n"
        f"- Field of Study: {field}\n"
        f"- Study Level: {level}\n"
        f"- Preferred Country: {country}"
    )

    try:
        response = _call_adaption(instructions, prompt)
        reply = _extract_output_text(response)
        if not reply:
            reply = "Sorry, I could not generate scholarship recommendations. Please try again."
        return jsonify({
            "reply": reply,
            "form_data": {"field": field, "level": level, "country": country},
        }), 200
    except Exception as exc:
        app.logger.exception("Adaption /api/search error: %s", exc)
        return jsonify({
            "error": "Failed to fetch scholarships from Adaption API. Please try again."
        }), 500


@app.route("/api/chat", methods=["POST"])
@app.route("/chat", methods=["POST"])
def api_chat():
    if not client:
        return jsonify({
            "error": "Server configuration error: ADAPTION_API_KEY is missing."
        }), 500

    data = request.get_json(silent=True) or {}
    message = _clean_text(data.get("message"), 1000)

    if not message:
        return jsonify({"error": "Message cannot be empty."}), 400

    form_data = data.get("form_data") if isinstance(data.get("form_data"), dict) else {}
    field = _clean_text(form_data.get("field"), 120) or "Not specified"
    level = _clean_text(form_data.get("level"), 40) or "Not specified"
    country = _clean_text(form_data.get("country"), 100) or "Not specified"

    initial_response = _clean_text(data.get("initial_response"), 8000)

    raw_history = data.get("history") if isinstance(data.get("history"), list) else []
    history = []
    for turn in raw_history[-20:]:
        if not isinstance(turn, dict):
            continue
        role = turn.get("role")
        content = _clean_text(turn.get("content"), 4000)
        if role in ("user", "assistant") and content:
            history.append({"role": role, "content": content})

    input_messages = list(history)

    if initial_response:
        already_present = any(
            turn["role"] == "assistant" and turn["content"].strip() == initial_response
            for turn in input_messages
        )
        if not already_present:
            initial_pair = [
                {
                    "role": "user",
                    "content": f"Initial deep search for {level} in {field} in {country}.",
                },
                {"role": "assistant", "content": initial_response},
            ]
            input_messages = initial_pair + input_messages

    input_messages.append({"role": "user", "content": message})

    instructions = (
        f"{BASE_INSTRUCTIONS}\n\n"
        f"Active Student Profile (never forget these details):\n"
        f"- Field of Study: {field}\n"
        f"- Study Level: {level}\n"
        f"- Preferred Country: {country}\n\n"
        "Use the previous scholarship results and conversation history as context. "
        "Answer the user's new follow-up question tailored to this profile."
    )

    try:
        response = _call_adaption(instructions, input_messages)
        reply = _extract_output_text(response)
        if not reply:
            reply = "Sorry, I could not generate a response. Please try again."
        return jsonify({"reply": reply}), 200
    except Exception as exc:
        app.logger.exception("Adaption /api/chat error: %s", exc)
        return jsonify({
            "error": "Failed to get response from Adaption API. Please try again."
        }), 500


if __name__ == "__main__":
    debug_mode = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    app.run(debug=debug_mode, host="127.0.0.1", port=5000)
