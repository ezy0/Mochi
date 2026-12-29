"""Spaced repetition: which word to ask next, and when to ask it again."""
import random
from collections.abc import Collection, Mapping
from datetime import date, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.review import Answer, Review
from app.models.word import Word

# A word is not asked again until this many other words have been answered.
MIN_GAP = 15

# Days until the next review after 1, 2, 3… right answers in a row.
INTERVALS = [1, 3, 7, 14, 30, 60, 120]


def choose_word(
    word_ids: Collection[int],
    reviews: Mapping[int, Review],
    last_answers: Mapping[int, int],
    today: date,
) -> int:
    """Pick the next word among `word_ids` (not empty).

    `reviews` holds the progress by word, and `last_answers` the position of
    the last answer to each word (the higher, the more recent).

    Once the gap is respected, the order is: failed words, words due today, new
    words, and finally the ones not due yet, so practice never runs out.
    """
    recent = set(sorted(last_answers, key=last_answers.__getitem__, reverse=True)[:MIN_GAP])
    allowed = [i for i in word_ids if i not in recent]
    if not allowed:
        # Too few words to respect the gap: take one of the 3 answered longest
        # ago (fewer in tiny lists), so that the order is not always the same.
        oldest = sorted(word_ids, key=last_answers.__getitem__)
        allowed = oldest[: min(3, (len(oldest) + 1) // 2)]

    failed = [i for i in allowed if i in reviews and reviews[i].level == 0]
    if failed:
        return min(failed, key=lambda i: last_answers.get(i, 0))

    due = [i for i in allowed if i in reviews and reviews[i].due_on <= today]
    unseen = [i for i in allowed if i not in reviews]
    if due or unseen:
        return random.choice(due or unseen)

    soonest = min(reviews[i].due_on for i in allowed)
    return random.choice([i for i in allowed if reviews[i].due_on == soonest])


class PracticeService:
    """Encapsulates the word practice."""

    @staticmethod
    def next_word(
        db: Session, exercise: str, categories: list[str] | None = None
    ) -> tuple[Word, int, int] | None:
        """Return the next word, the number of words due today and of new ones.

        Multiple categories use OR logic. Returns None if no word matches.
        """
        query = db.query(Word.id)
        names = [c.strip().lower() for c in categories or [] if c.strip()]
        if names:
            query = query.filter(Word.categories.any(Category.name.in_(names)))
        word_ids = {word_id for (word_id,) in query}
        if not word_ids:
            return None

        today = date.today()
        reviews = {
            r.word_id: r
            for r in db.query(Review).filter(Review.exercise == exercise)
            if r.word_id in word_ids
        }
        # Any exercise counts: the word was seen either way
        last_answers = dict(
            db.query(Answer.word_id, func.max(Answer.id)).group_by(Answer.word_id).tuples()
        )

        word = db.get(Word, choose_word(word_ids, reviews, last_answers, today))
        due = sum(r.due_on <= today for r in reviews.values())
        return word, due, len(word_ids) - len(reviews)

    @staticmethod
    def record(db: Session, word_id: int, exercise: str, correct: bool) -> int | None:
        """Save an answer and return in how many days the word is due again.

        Returns None if the word does not exist.
        """
        if db.get(Word, word_id) is None:
            return None

        today = date.today()
        review = db.get(Review, (word_id, exercise))
        if review is None:
            review = Review(word_id=word_id, exercise=exercise, level=0, due_on=today)
            db.add(review)

        if not correct:
            review.level = 0
            review.due_on = today
        elif review.due_on <= today:
            review.level = min(review.level + 1, len(INTERVALS))
            review.due_on = today + timedelta(days=INTERVALS[review.level - 1])
        # Right but ahead of time: it keeps its date, or practising a lot in one
        # day would push the word months away.

        db.add(Answer(word_id=word_id, exercise=exercise, correct=correct))
        db.commit()
        return (review.due_on - today).days
