CREATE TABLE budget_comparison_rules (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0,
 percent_threshold REAL NOT NULL DEFAULT 20 CHECK(percent_threshold > 0 AND percent_threshold <= 10000),
 minimum_difference REAL NOT NULL DEFAULT 10 CHECK(minimum_difference > 0),
 PRIMARY KEY(user_id, category_id)
);
