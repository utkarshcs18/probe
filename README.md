# ResearchMind: Multi-Agent Research System

Enter a topic and get a structured research report, followed by an AI critique of that report. Built with LangChain, OpenAI, Tavily and Streamlit.

## About

Researching a topic usually means searching, opening pages, taking notes, writing and then reviewing the draft. ResearchMind splits that work into four specialised stages, each with one job. Two stages are tool-using agents and two are prompt chains.

The project is a compact example of how to combine agents, tools and LLM chains in one sequential pipeline.

## Features

- Web search through Tavily (up to 5 results per search call)
- Page scraping with requests and BeautifulSoup
- Report with Introduction, Key Findings, Conclusion and Sources
- Critic review with a score out of 10, strengths and areas to improve
- Streamlit web interface with Markdown report download
- Command-line mode

## How it works

```mermaid
flowchart LR
    T[Topic] --> S[Search Agent]
    S --> R[Reader Agent]
    S --> W[Writer Chain]
    R --> W
    W --> C[Critic Chain]
    C --> O[Report + Feedback]
```

| Stage | Type | Input | Output |
|---|---|---|---|
| Search | Agent with `web_search` | Topic | Summary of search findings |
| Reader | Agent with `scrape_url` | First 800 characters of the search output | Content from a chosen page |
| Writer | Prompt chain | Topic, search and reader output | Research report |
| Critic | Prompt chain | Report | Score and feedback |

All stages use `gpt-4o-mini` with temperature 0.

## Tech stack

| Purpose | Tool |
|---|---|
| Orchestration | LangChain |
| Language model | OpenAI `` |
| Search | Tavily |
| Scraping | Requests, BeautifulSoup |
| Interface | Streamlit |
| Configuration | python-dotenv |

## Project structure

```
