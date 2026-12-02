import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/mock_test/widgets/reading_passage_widget.dart';

void main() {
  group('ReadingPassageWidget', () {
    test('formats Part 6 placeholders', () {
      const source = 'The meeting starts at [[147]].';

      final result = ReadingPassageWidget.formatPart6Passage(source);

      expect(result, 'The meeting starts at (147) __________.');
    });

    test('keeps ordinary text unchanged when formatting Part 6', () {
      const source = 'This passage has no blank marker.';

      expect(ReadingPassageWidget.formatPart6Passage(source), source);
    });

    testWidgets('renders Markdown headings, bold and paragraphs', (
      tester,
    ) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: ReadingPassageWidget(
                  data: '''
# Harbis Stationery Store

**Seasonal items**

Prices indicated are for in-store purchases only.
''',
                ),
              ),
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Harbis Stationery Store'), findsOneWidget);
      expect(find.text('Seasonal items'), findsOneWidget);
      expect(
        find.text('Prices indicated are for in-store purchases only.'),
        findsOneWidget,
      );
    });

    testWidgets('renders Markdown tables', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: ReadingPassageWidget(
                  data: '''
| Item | Price |
| --- | ---: |
| Box of cards | £8.99 |
| Desk lamp | £19.99 |
''',
                ),
              ),
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Item'), findsOneWidget);
      expect(find.text('Price'), findsOneWidget);
      expect(find.text('Box of cards'), findsOneWidget);
      expect(find.text('£8.99'), findsOneWidget);
    });

    testWidgets('shows Highlight control when enabled by parent', (
      tester,
    ) async {
      var enabled = true;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ReadingPassageWidget(
              data: 'A reading paragraph.',
              showHighlightControl: true,
              highlightEnabled: enabled,
              onHighlightEnabledChanged: (value) {
                enabled = value;
              },
            ),
          ),
        ),
      );

      expect(find.text('Highlight nội dung'), findsOneWidget);
      expect(find.byType(Switch), findsOneWidget);
    });
  });
}
