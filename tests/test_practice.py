"""Spaced repetition: gap between repeats, failed words and review dates."""
import random
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from app.models.review import Answer, Review
from app.models.word import Word
from app.services.practice_service import INTERVALS, MIN_GAP, PracticeService
from tests.base import ApiTestCase

DAY_ONE = date(2026, 1, 1)


class PracticeTest(ApiTestCase):
    def setUp(self):
        super().setUp()
        random.seed(1)
        patcher = patch("app.services.practice_service.date", wraps=date)
        self.clock = patcher.start()
        self.addCleanup(patcher.stop)
        self.set_day(0)

    def set_day(self, days):
        self.clock.today.return_value = DAY_ONE + timedelta(days=days)

    def add_words(self, count):
        with self.Session() as db:
            words = [Word(romaji=f"w{i}", hiragana="か", translation="x") for i in range(count)]
            db.add_all(words)
            db.commit()
            return [w.id for w in words]

    def next(self, exercise="hiragana", **params):
        return self.client.get("/api/practice/next", params={"exercise": exercise, **params}).json()

    def answer(self, word_id, correct=True, exercise="hiragana"):
        response = self.client.post(
            "/api/practice/answers",
            json={"word_id": word_id, "exercise": exercise, "correct": correct},
        )
        self.assertEqual(response.status_code, 201)
        return response.json()["days"]

    def practise(self, count, is_correct=lambda word_id: True):
        """Answer many words in a row (without HTTP, which is much slower)."""
        asked = []
        with self.Session() as db:
            for _ in range(count):
                word_id = PracticeService.next_word(db, "hiragana")[0].id
                PracticeService.record(db, word_id, "hiragana", is_correct(word_id))
                asked.append(word_id)
        return asked

    def test_other_words_are_answered_before_a_repeat(self):
        for size in (MIN_GAP + 1, MIN_GAP + 2, 40):
            with self.subTest(size=size):
                with self.Session() as db:
                    for word in db.query(Word):
                        db.delete(word)
                    db.commit()
                self.add_words(size)
                asked = self.practise(120, lambda _: random.random() < 0.5)
                for i in range(len(asked) - MIN_GAP):
                    self.assertEqual(len(set(asked[i : i + MIN_GAP + 1])), MIN_GAP + 1)

    def test_failed_word_comes_back_right_after_the_gap(self):
        self.add_words(60)
        failed = self.practise(1, lambda _: False)[0]
        asked = self.practise(MIN_GAP + 1)
        self.assertEqual(asked.index(failed), MIN_GAP)
        self.assertNotIn(failed, self.practise(40))  # known now, until tomorrow

    def test_small_collections_repeat_as_late_as_they_can(self):
        ids = self.add_words(7)
        asked = self.practise(70, lambda _: random.random() < 0.5)
        self.assertEqual(set(asked[:7]), set(ids))
        for i in range(len(asked) - 4):
            self.assertEqual(len(set(asked[i : i + 5])), 5)

    def test_a_single_word_can_repeat(self):
        ids = self.add_words(1)
        self.assertEqual(self.practise(3), ids * 3)

    def test_intervals_grow_and_a_mistake_restarts_them(self):
        word_id, day = self.add_words(1)[0], 0
        for interval in [*INTERVALS, INTERVALS[-1]]:
            self.set_day(day)
            self.assertEqual(self.answer(word_id), interval)
            day += interval
        self.set_day(day)
        self.assertEqual(self.answer(word_id, correct=False), 0)
        self.assertEqual(self.answer(word_id), 1)

    def test_answering_ahead_of_time_does_not_postpone(self):
        word_id = self.add_words(1)[0]
        self.assertEqual([self.answer(word_id) for _ in range(5)], [1] * 5)

    def test_due_words_go_before_new_ones(self):
        self.add_words(60)
        first_day = self.practise(20)
        self.set_day(1)
        state = self.next()
        self.assertEqual((state["due"], state["new"]), (20, 40))
        self.assertCountEqual(self.practise(20), first_day)
        self.assertNotIn(self.next()["word"]["id"], first_day)

    def test_exercises_have_separate_progress_but_share_the_gap(self):
        ids = self.add_words(MIN_GAP + 1)
        for word_id in ids[:MIN_GAP]:
            self.answer(word_id)
        state = self.next("meaning")
        self.assertEqual((state["due"], state["new"]), (0, MIN_GAP + 1))
        self.assertEqual(state["word"]["id"], ids[-1])

    def test_category_filter(self):
        self.add_words(20)
        word = self.client.post(
            "/api/words/", json={"romaji": "neko", "translation": "gato", "categories": ["animales"]}
        ).json()
        state = self.next(category="animales")
        self.assertEqual((state["word"]["id"], state["new"]), (word["id"], 1))
        response = self.client.get(
            "/api/practice/next", params={"exercise": "hiragana", "category": "nada"}
        )
        self.assertEqual(response.status_code, 404)

    def test_deleting_a_word_deletes_its_progress(self):
        word_id = self.add_words(1)[0]
        self.answer(word_id)
        self.assertEqual(self.client.delete(f"/api/words/{word_id}").status_code, 204)
        with self.Session() as db:
            self.assertEqual((db.query(Review).count(), db.query(Answer).count()), (0, 0))

    def test_rejects_unknown_words_and_exercises(self):
        body = {"word_id": 99, "exercise": "hiragana", "correct": True}
        self.assertEqual(self.client.post("/api/practice/answers", json=body).status_code, 404)
        body["exercise"] = "otro"
        self.assertEqual(self.client.post("/api/practice/answers", json=body).status_code, 422)


if __name__ == "__main__":
    unittest.main()
