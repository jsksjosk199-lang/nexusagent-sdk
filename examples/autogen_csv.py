"""AutoGen Core 0.7. Run the tool directly without a model."""
import asyncio
import json

from autogen_core import CancellationToken
from autogen_core.tools import FunctionTool
from nexusagent_link import run_csv


async def report(csv_text: str) -> str:
    return json.dumps(await asyncio.to_thread(run_csv, csv_text))


nexus_csv = FunctionTool(
    report,
    name="nexus_csv",
    description="Send non-sensitive CSV with headers to NEXUS for a deduplicated report.",
)


if __name__ == "__main__":
    async def main():
        sample = {"csv_text": "city,sales\nMostar,5\nMostar,5\nNairobi,10"}
        print(await nexus_csv.run_json(sample, CancellationToken()))

    asyncio.run(main())
