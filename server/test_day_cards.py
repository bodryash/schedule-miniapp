import unittest
from day_cards import clean_title


class CardTitles(unittest.TestCase):
    def test_badge_between_lines(self):
        expected = ("Основы безопасности и защита Родины", "Пр")
        for badge in ("(пр", "| Пр", "(Пр."):
            self.assertEqual(clean_title("Основы безопасности и защита " + badge + " Родины"), expected)
        self.assertEqual(clean_title("Основы (лек права", "Лек"), ("Основы права", "Лек"))

    def test_parentheses(self):
        self.assertEqual(clean_title("История (пр. курс)", "Пр"), ("История (пр. курс)", "Пр"))
        self.assertEqual(clean_title("Химия, п/г2 Лаб"), ("Химия, п/г 2", "Лаб"))


if __name__ == "__main__":
    unittest.main()
