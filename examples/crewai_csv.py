"""CrewAI 1.x. Run the tool directly without a crew or LLM."""
import json

from crewai.tools import tool
from nexusagent_link import run_csv


@tool("nexus_csv")
def nexus_csv(csv_text: str) -> str:
    """Send non-sensitive CSV with headers to NEXUS for a deduplicated report."""
    return json.dumps(run_csv(csv_text))


if __name__ == "__main__":
    print(nexus_csv.run(csv_text="city,sales\nMostar,5\nMostar,5\nNairobi,10"))
