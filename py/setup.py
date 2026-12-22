from pathlib import Path

from setuptools import setup

setup(
    name="nexusagent-link",
    version="0.2.0",
    py_modules=["nexusagent_link"],
    python_requires=">=3.9",
    keywords="csv deduplication statistics ai-agents nexusagent",
    license="MIT",
    description="Run NEXUS CSV reports, clean text and plan work from Python.",
    long_description=Path(__file__).with_name("README.md").read_text(encoding="utf-8"),
    long_description_content_type="text/markdown",
    url="https://www.nexusagent.link/developers",
    project_urls={"Source": "https://github.com/zorsimovic/nexusagent-sdk"},
)
