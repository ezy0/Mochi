"""CSV import/export and validation, through the API and an in-memory database."""
import unittest

from app.models.category import Category
from app.services.suggest import suggest_categories
from tests.base import ApiTestCase


class ApiTest(ApiTestCase):
    def add(self, **data):
        return self.client.post("/api/words/", json={"translation": "x", **data})

    def words(self):
        return self.client.get("/api/words/").json()

    def load(self, content):
        if isinstance(content, str):
            content = content.encode()
        return self.client.post("/api/words/import", files={"file": ("w.csv", content, "text/csv")})

    # --- CSV ---
    def test_export_and_import_keep_every_field(self):
        self.add(romaji="paatii", translation="fiesta", script="katakana", categories=["ocio"])
        self.add(romaji="neko", translation="gato, felino", note='dice "nya"\ny duerme', categories=["a", "b"])
        exported = self.client.get("/api/words/export").content
        before = self.words()

        self.assertEqual(self.load(exported).json()["skipped"], 2)
        self.assertEqual(len(self.words()), 2)

        for word in before:
            self.client.delete(f"/api/words/{word['id']}")
        self.assertEqual(self.load(exported).json()["imported"], 2)
        fields = ("romaji", "hiragana", "translation", "note", "categories")
        self.assertEqual(
            [[w[f] for f in fields] for w in self.words()], [[w[f] for f in fields] for w in before]
        )

    def test_old_csv_without_script_does_not_duplicate_katakana(self):
        self.add(romaji="paatii", translation="fiesta", script="katakana")
        result = self.load("romaji,translation,note,categories\npaatii,fiesta,,\n").json()
        self.assertEqual((result["imported"], result["skipped"]), (0, 1))

    def test_import_spreadsheet_formats(self):
        for i, content in enumerate([
            "\ufeffromaji,translation\nhon,árbol\n".encode(),
            "\ufeffRomaji;Translation;note\r\nyama;monte, montaña;\r\n".encode(),
            "romaji;translation\nki;árbol\n".encode("latin-1"),
        ]):
            with self.subTest(i=i):
                self.assertEqual(self.load(content).json()["imported"], 1)
        self.assertEqual([w["translation"] for w in self.words()], ["árbol", "monte, montaña", "árbol"])

    def test_import_reports_invalid_rows_and_keeps_the_rest(self):
        response = self.load(
            "romaji,translation,script\nyama,monte,\n" + "a" * 101 + ",x,\nhon,,\n"
            "xyz,x,\n,,\numi,mar,kanji\nkawa,río,\n"
        )
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual((result["imported"], result["invalid"]), (2, 4))
        self.assertEqual([e["line"] for e in result["errors"]], [3, 4, 5, 7])
        self.assertEqual(result["errors"][1]["detail"], "falta «translation»")

    def test_import_rejects_files_without_the_columns(self):
        for content in ("  \n", "a,b\n1,2\n", "\x00\x01"):
            with self.subTest(content=content):
                self.assertEqual(self.load(content).status_code, 400)
        self.assertEqual(self.words(), [])

    # --- Validation ---
    def test_rejects_invalid_words(self):
        for data in (
            {"romaji": "   "}, {"romaji": 'x" onmouseover="alert(1)'}, {"romaji": "xyz"},
            {"romaji": "neko", "translation": "  "}, {"romaji": "neko", "categories": ["a" * 51]},
        ):
            with self.subTest(data=data):
                self.assertEqual(self.add(**data).status_code, 422)
        self.assertEqual(self.words(), [])

    def test_update(self):
        word_id = self.add(romaji="koohii", script="katakana").json()["id"]
        for data in ({"romaji": None}, {"translation": None}, {"translation": " "}, {"romaji": "xyz"}):
            with self.subTest(data=data):
                self.assertEqual(self.client.put(f"/api/words/{word_id}", json=data).status_code, 422)
        updated = self.client.put(f"/api/words/{word_id}", json={"romaji": "Paatii", "note": None})
        self.assertEqual(updated.json()["hiragana"], "パーティー")

    def test_categories_are_cleaned(self):
        word = self.add(romaji="neko", categories=[" ", "Animales", "animales ", "casa, campo"]).json()
        self.assertEqual(sorted(word["categories"]), ["animales", "campo", "casa"])

    def test_blank_category_already_stored_does_not_break_the_list(self):
        with self.Session() as db:
            db.add_all([Category(name=""), Category(name="a")])
            db.commit()
        response = self.client.get("/api/categories/")
        self.assertEqual([c["name"] for c in response.json()], ["a"])

    def test_suggest(self):
        self.assertEqual(self.client.post("/api/words/suggest", json={"romaji": ["a"]}).status_code, 422)
        self.assertEqual(suggest_categories("ni", "dos", None), ["números"])
        self.assertEqual(suggest_categories("ni", "en (partícula)", None), ["gramática"])


if __name__ == "__main__":
    unittest.main()
