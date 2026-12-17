# TOEIC Mobile – Stage 4 correction patch

This patch is intended to be applied **after** `toeic_mobile_phase4_changes.zip`.

## Corrections

1. `flashcard_session_repository_test.dart`: the fake remote now returns the same mode passed in the create request. The production repository correctly rejects a mismatched response; the old fake always returned `NEW`, even when the test requested `REVIEW`.
2. `personal_vocabulary_provider_test.dart`: after deleting the topic created by the test, the pre-seeded `topic-a` must remain. The old assertion incorrectly expected the entire list to become empty.
3. `vocabulary_topics_screen.dart`: adds a prominent, tappable **Từ vựng cá nhân** card in the visible content area, rather than relying only on the small person icon in the scrolled-off header.
4. `personal_vocabulary_screen.dart`: adds a direct Flashcard action on every personal topic row. It opens the existing start dialog with `scope=PERSONAL`; the existing topic-detail Flashcard action remains available.

## User navigation after applying

- Từ vựng tab → **Từ vựng cá nhân** card.
- Create a personal vocabulary topic using **Tạo bộ từ**.
- Add words in the topic.
- Tap the Flashcard icon on that topic row to start a `PERSONAL` Flashcard Session; choose `NEW` or `REVIEW` and 1–50 cards.
- Alternatively, open the topic and tap **Học bộ từ này bằng Flashcard**.

## Files

- `apps/mobile/lib/features/learning/screens/vocabulary/vocabulary_topics_screen.dart`
- `apps/mobile/lib/features/learning/screens/vocabulary/personal_vocabulary_screen.dart`
- `apps/mobile/test/features/learning/flashcard_session_repository_test.dart`
- `apps/mobile/test/features/learning/providers/personal_vocabulary_provider_test.dart`

## Validation

Run from `apps/mobile`:

```powershell
dart format `
  lib/features/learning/screens/vocabulary/vocabulary_topics_screen.dart `
  lib/features/learning/screens/vocabulary/personal_vocabulary_screen.dart `
  test/features/learning/flashcard_session_repository_test.dart `
  test/features/learning/providers/personal_vocabulary_provider_test.dart

flutter analyze
flutter test test/features/learning/flashcard_session_repository_test.dart
flutter test test/features/learning/providers/personal_vocabulary_provider_test.dart
flutter test
```

The patch was structurally inspected, but Dart/Flutter are not installed in the packaging environment. Therefore no claim is made that `flutter analyze` or the tests were executed here.
