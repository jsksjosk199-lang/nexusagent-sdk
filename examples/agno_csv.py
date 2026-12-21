"""Run a synthetic CSV report through Agno's MCP tools without a model or API key.

Install with python -m pip install "agno[mcp]==3.3.5" "fastmcp==4.2.10" "mcp==2.4.0"
Run with python agno_csv.py
"""
import asyncio
import json
import os

os.environ["AGNO_TELEMETRY"] = "false"
os.environ["FASTMCP_TELEMETRY_MODE"] = "off"
os.environ["OTEL_SDK_DISABLED"] = "true"
os.environ["DO_NOT_TRACK"] = "1"

from agno.tools.function import FunctionCall
from agno.tools.mcp import MCPTools


async def main() -> None:
    # This input is sent to the public NEXUS service. Use non-sensitive data only.
    async with MCPTools(
        url="https://www.nexusagent.link/mcp",
        transport="streamable-http",
        include_tools=["csv_report"],
        timeout_seconds=20,
    ) as tools:
        call = FunctionCall(
            function=tools.functions["csv_report"],
            arguments={"csv": "city,sales\nMostar,5\nMostar,5\nNairobi,10"},
        )
        response = await call.aexecute()
        if response.status != "success":
            raise RuntimeError("The CSV report could not be completed.")
        report = json.loads(response.result.content)

    assert report["verified"] is True
    assert report["unique_rows"] == 2 and report["duplicates_removed"] == 1
    assert report["columns"][1]["sum"] == 15
    assert report["cost"]["amount_cents"] == 0
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
