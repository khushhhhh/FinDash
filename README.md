# 📊 FinDash - Modern Finance SaaS Platform

FinDash is a premium, full-stack Financial Management dashboard built using Next.js, Hono API, Drizzle ORM, and Neon PostgreSQL. It features clean data visualization, interactive account and transaction management, and secure Clerk authentication.

**🌐 Live Demo:** [https://fin-dash-two-livid.vercel.app/](https://fin-dash-two-livid.vercel.app/)

---

## 🚀 Features

*   **📊 Dynamic Dashboard Summary:** View your total remaining balance, income, and expenses with percentage changes over customizable timeframes.
*   **📈 Rich Visual Charts:** Toggle seamlessly between Area, Bar, and Line charts to track and analyze your spending trends over time.
*   **🏷️ Category Allocation:** View a visual breakdown of your top expenses in interactive Pie/Donut charts.
*   **💳 Account Management:** Create, update, and manage multiple accounts (e.g., checking, savings, credit cards).
*   **📝 Transaction Ledger:** Log individual transactions with customizable payees, categories, amounts, dates, and notes. Supports search, pagination, and bulk actions.
*   **🔐 Seamless Authentication:** Secure login, registration, and user session management powered by Clerk.
*   **🔌 Integrations Ready:** Pre-configured scaffolding for Plaid bank synchronization and LemonSqueezy subscription billing.

---

## 🛠️ Tech Stack

*   **Framework:** [Next.js 14](https://nextjs.org/) (App Router)
*   **Backend API:** [Hono.js](https://hono.dev/) (Mounted on Next.js API Routes)
*   **Database:** [Neon PostgreSQL](https://neon.tech/) (Serverless Postgres)
*   **ORM:** [Drizzle ORM](https://orm.drizzle.team/)
*   **Authentication:** [Clerk](https://clerk.com/)
*   **Styling:** [Tailwind CSS](https://tailwindcss.com/) & [shadcn/ui](https://ui.shadcn.com/)
*   **Charts:** [Recharts](https://recharts.org/)
*   **State & Fetching:** [TanStack Query (React Query)](https://tanstack.com/query/latest)

---

## 📦 Database Schema

FinDash's relational database consists of 5 core tables designed using Drizzle ORM:

```mermaid
erDiagram
    accounts {
        text id PK
        text name
        text plaid_id
        text user_id
    }
    categories {
        text id PK
        text name
        text plaid_id
        text user_id
    }
    transactions {
        text id PK
        integer amount
        text payee
        text notes
        timestamp date
        text account_id FK
        text category_id FK
    }
    connected_banks {
        text id PK
        text user_id
        text access_token
    }
    subscriptions {
        text id PK
        text user_id UK
        text subscription_id UK
        text status
    }

    accounts ||--o{ transactions : "has many"
    categories ||--o{ transactions : "has many"
```

---

## ⚙️ Getting Started

### Prerequisites

*   Node.js (v18+)
*   NPM or Bun package manager

### Installation

1.  **Clone the Repository:**
    ```bash
    git clone https://github.com/khushhhhh/FinDash.git
    cd FinDash
    ```

2.  **Install Dependencies:**
    ```bash
    npm install
    ```

3.  **Setup Environment Variables:**
    Create a `.env.local` file in the root directory and configure the following variables:
    ```env
    # Clerk Auth Keys
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
    CLERK_SECRET_KEY=your_clerk_secret_key
    NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
    NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
    NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/
    NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/

    # Neon PostgreSQL URL
    DATABASE_URL="postgresql://user:pass@host/db?sslmode=require"

    # Local URL
    NEXT_PUBLIC_APP_URL=http://localhost:3000

    # (Optional) Plaid Banking Keys
    PLAID_CLIENT_TOKEN=
    PLAID_SECRET_TOKEN=

    # (Optional) LemonSqueezy Billing Keys
    LEMONSQUEEZY_STORE_ID=
    LEMONSQUEEZY_PRODUCT_ID=
    LEMONSQUEEZY_API_KEY=
    LEMONSQUEEZY_WEBHOOK_SECRET=

    # (Optional) Bill-scan feature: OCR service + LLM normalization
    PADDLE_OCR_SERVICE_URL=http://localhost:8000
    ANTHROPIC_API_KEY=
    ```

4.  **Database Migration:**
    Push the database schema directly to Neon:
    ```bash
    npx drizzle-kit push
    ```

5.  **Run Development Server:**
    ```bash
    npm run dev
    ```
    Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

---

## 🧾 Bill-Scan OCR Service (optional)

The "Scan Bill" feature (photo receipt → pre-filled transaction) uses [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), a Python-only library, so it runs as a small standalone FastAPI service alongside the Next.js dev server rather than inside the Hono API route. See [docs/paddle-ocr-integration.md](docs/paddle-ocr-integration.md) for the full architecture.

You only need this running if you're using the "Scan Bill" button — the rest of the app works without it.

1.  **Set up the Python service** (from the repo root). Requires **Python 3.9–3.13** — `paddlepaddle` doesn't publish wheels for 3.14+ yet, so if `python3 --version` shows 3.14 or newer, install a compatible version first (e.g. `brew install python@3.12` on macOS) and use that instead:
    ```bash
    cd ocr-service
    python3.12 -m venv .venv   # or python3, if it's already 3.9-3.13
    source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    ```

2.  **Run it** (keep this running in its own terminal, alongside `npm run dev`):
    ```bash
    uvicorn main:app --port 8000
    ```
    First run downloads PaddleOCR's model weights, so it'll be slower to start than subsequent runs.

3.  **Point the Next.js app at it:** `PADDLE_OCR_SERVICE_URL` in `.env.local` should match wherever it's running (`http://localhost:8000` by default). You'll also need `ANTHROPIC_API_KEY` set, since the OCR text is structured into a draft transaction via an LLM call.

If the service isn't running, "Scan Bill" fails with a clear "OCR service unreachable" error rather than crashing the app.

---

## 🛡️ License

Distributed under the MIT License.
