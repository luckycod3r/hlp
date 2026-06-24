import sqlite3
from pathlib import Path


DB_PATH = Path(__file__).resolve().parents[1] / "localbuddy.db"


def connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS profiles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                city TEXT NOT NULL,
                contact TEXT NOT NULL,
                bio TEXT NOT NULL DEFAULT '',
                avatar_color TEXT NOT NULL DEFAULT '#4f46e5',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS skills (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('teach', 'learn')),
                FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE
            );

            """
        )

        count = conn.execute("SELECT COUNT(*) FROM profiles").fetchone()[0]
        if count == 0:
            seed(conn)


def seed(conn):
    samples = [
        {
            "name": "Аня Смирнова",
            "city": "Москва",
            "contact": "@anya_design",
            "bio": "UX/UI дизайнер, помогает собрать первое портфолио.",
            "can_teach": ["Figma", "UX research", "Презентации"],
            "wants_to_learn": ["Python", "SQL"],
            "avatar_color": "#ef4444",
        },
        {
            "name": "Илья Орлов",
            "city": "Казань",
            "contact": "@ilya_code",
            "bio": "Backend-разработчик, любит простые API и базы данных.",
            "can_teach": ["Python", "SQLite", "FastAPI"],
            "wants_to_learn": ["Vue", "Английский"],
            "avatar_color": "#2563eb",
        },
        {
            "name": "Мария Белова",
            "city": "Санкт-Петербург",
            "contact": "@maria_photo",
            "bio": "Фотограф, разбирает съемку, свет и обработку.",
            "can_teach": ["Фотография", "Lightroom"],
            "wants_to_learn": ["Figma", "SMM"],
            "avatar_color": "#16a34a",
        },
    ]

    for item in samples:
        create_profile(item, conn=conn)


def normalize_skills(value):
    if isinstance(value, list):
        return [item.strip() for item in value if str(item).strip()]
    return [item.strip() for item in str(value or "").split(",") if item.strip()]


def row_to_profile(row, conn):
    skills = conn.execute(
        "SELECT title, kind FROM skills WHERE profile_id = ? ORDER BY title",
        (row["id"],),
    ).fetchall()
    return {
        "id": row["id"],
        "name": row["name"],
        "city": row["city"],
        "contact": row["contact"],
        "bio": row["bio"],
        "avatar_color": row["avatar_color"],
        "created_at": row["created_at"],
        "can_teach": [skill["title"] for skill in skills if skill["kind"] == "teach"],
        "wants_to_learn": [skill["title"] for skill in skills if skill["kind"] == "learn"],
    }


def create_profile(payload, conn=None):
    owns_connection = conn is None
    conn = conn or connect()
    try:
        cursor = conn.execute(
            """
            INSERT INTO profiles (name, city, contact, bio, avatar_color)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                payload.get("name", "").strip(),
                payload.get("city", "").strip(),
                payload.get("contact", "").strip(),
                payload.get("bio", "").strip(),
                payload.get("avatar_color", "#4f46e5"),
            ),
        )
        profile_id = cursor.lastrowid

        for title in normalize_skills(payload.get("can_teach")):
            conn.execute(
                "INSERT INTO skills (profile_id, title, kind) VALUES (?, ?, 'teach')",
                (profile_id, title),
            )
        for title in normalize_skills(payload.get("wants_to_learn")):
            conn.execute(
                "INSERT INTO skills (profile_id, title, kind) VALUES (?, ?, 'learn')",
                (profile_id, title),
            )

        if owns_connection:
            conn.commit()

        row = conn.execute("SELECT * FROM profiles WHERE id = ?", (profile_id,)).fetchone()
        return row_to_profile(row, conn)
    finally:
        if owns_connection:
            conn.close()


def update_profile(profile_id, payload):
    with connect() as conn:
        row = conn.execute("SELECT * FROM profiles WHERE id = ?", (profile_id,)).fetchone()
        if row is None:
            return None

        conn.execute(
            """
            UPDATE profiles
            SET name = ?, city = ?, contact = ?, bio = ?, avatar_color = ?
            WHERE id = ?
            """,
            (
                payload.get("name", "").strip(),
                payload.get("city", "").strip(),
                payload.get("contact", "").strip(),
                payload.get("bio", "").strip(),
                payload.get("avatar_color", "#4f46e5"),
                profile_id,
            ),
        )
        conn.execute("DELETE FROM skills WHERE profile_id = ?", (profile_id,))

        for title in normalize_skills(payload.get("can_teach")):
            conn.execute(
                "INSERT INTO skills (profile_id, title, kind) VALUES (?, ?, 'teach')",
                (profile_id, title),
            )
        for title in normalize_skills(payload.get("wants_to_learn")):
            conn.execute(
                "INSERT INTO skills (profile_id, title, kind) VALUES (?, ?, 'learn')",
                (profile_id, title),
            )

        updated = conn.execute("SELECT * FROM profiles WHERE id = ?", (profile_id,)).fetchone()
        return row_to_profile(updated, conn)


def list_profiles():
    with connect() as conn:
        rows = conn.execute("SELECT * FROM profiles ORDER BY created_at DESC, id DESC").fetchall()
        return [row_to_profile(row, conn) for row in rows]


def search_profiles(q="", can_teach="", wants_to_learn=""):
    q = q.strip().lower()
    can_teach = can_teach.strip().lower()
    wants_to_learn = wants_to_learn.strip().lower()

    profiles = list_profiles()
    result = []
    for profile in profiles:
        text = " ".join(
            [
                profile["name"],
                profile["city"],
                profile["bio"],
                " ".join(profile["can_teach"]),
                " ".join(profile["wants_to_learn"]),
            ]
        ).lower()
        teaches = [skill.lower() for skill in profile["can_teach"]]
        learns = [skill.lower() for skill in profile["wants_to_learn"]]

        if q and q not in text:
            continue
        if can_teach and not any(can_teach in skill for skill in teaches):
            continue
        if wants_to_learn and not any(wants_to_learn in skill for skill in learns):
            continue
        result.append(profile)

    return result


def list_categories():
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT DISTINCT title FROM skills
            ORDER BY title
            """
        ).fetchall()
        return [row["title"] for row in rows]
