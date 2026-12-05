"""Follow-up questions about an analysis, in a conversation tied to a routine version.

The agent is a LangChain `create_agent` streamed to the front over AG-UI (CopilotKit's
`LangGraphAGUIAgent`), one per request. Its history is LangGraph's checkpointer, one
thread per version (`<user_id>:<number>`), in the `chat` schema that no client role can
read; the API alone checks who may open a thread.

Re-exports the public surface (`history_store`, `own`, `thread`, `answer`, `suggest`,
`history`, `conversations`, `FAILED`, `REFUSED`); internal building blocks live in
`context`, `tools`, `stream`, `store`, `run`, and `suggestions`.
"""

from skincare.chat.run import answer
from skincare.chat.store import conversations, history, history_store, own, thread
from skincare.chat.stream import FAILED, REFUSED
from skincare.chat.suggestions import suggest

__all__ = [
    "FAILED",
    "REFUSED",
    "answer",
    "conversations",
    "history",
    "history_store",
    "own",
    "suggest",
    "thread",
]
