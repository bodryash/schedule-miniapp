CREATE TABLE IF NOT EXISTS forum_attendance (
  post INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  tg_id INTEGER NOT NULL,
  choice INTEGER NOT NULL CHECK (choice IN (-1, 1)),
  PRIMARY KEY (post, tg_id)
);
