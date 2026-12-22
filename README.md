<p align="left">
  <img src="kidsplaza.png" alt="KidsPlaza Logo" width="300"/>
</p>

This repository provides an internal **MCP server** on **Google Cloud Run** that lets **Claude** operate **Meta Ads** through a custom connector, where Claude only drafts plans and **every change is approved by a human** before it reaches Meta.

---

## Overview

> **This README documents the behavior and scope of the current architecture development branch:**  
> **`branch_2x`**

`branch_2x` represents the active **2.x development line**.

Documentation: [docs/](docs/README.md)

## Deployment

branch_2x → main → deploy

| Branch | Purpose |
|------|--------|
| `main` | **Production** – stable, deployed server |
| `branch_1x` | Version **1.x** – local CLI running on a laptop |
| `branch_2x` | Version **2.x** – MCP server on Google Cloud Run |

---

## Ownership

```text
- Internal: quang.nn@kidsplaza.vn  
- External: nhatquang.nguyen.129@gmail.com  
Or reach out via the internal Slack channel #data-engineering

Disclaimer:

This project is intended for **internal use only**.