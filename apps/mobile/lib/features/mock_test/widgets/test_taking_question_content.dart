import 'package:flutter/material.dart';

import '../../../shared/widgets/answer_option_tile.dart';
import '../../../shared/widgets/app_badge.dart';
import '../../../shared/widgets/app_card.dart';
import '../../../theme/app_colors.dart';
import '../models/test_attempt_group.dart';
import '../models/test_attempt_question.dart';
import 'audio_player_widget.dart';
import 'exam_image_widget.dart';
import 'reading_passage_widget.dart';

class TestTakingQuestionContent extends StatelessWidget {
  const TestTakingQuestionContent({
    super.key,
    required this.question,
    required this.group,
    required this.selectedOption,
    required this.onSelect,
    required this.onClear,
    required this.highlightEnabled,
    required this.highlightedSnippets,
    required this.onHighlightEnabledChanged,
    this.onAddHighlight,
    this.onRemoveHighlight,
  });

  final TestAttemptQuestion question;
  final TestAttemptGroup? group;
  final String? selectedOption;
  final ValueChanged<String> onSelect;
  final VoidCallback onClear;
  final bool highlightEnabled;
  final List<String> highlightedSnippets;
  final ValueChanged<bool> onHighlightEnabledChanged;
  final ValueChanged<String>? onAddHighlight;
  final ValueChanged<String>? onRemoveHighlight;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            AppBadge(
              label: 'Part ${question.part}',
              bg: AppColors.blueChipBg,
              fg: AppColors.blueChipFg,
            ),
            const SizedBox(width: 8),
            AppBadge(
              label: question.isListening ? 'Listening' : 'Reading',
              bg: question.isListening
                  ? AppColors.purpleChipBg
                  : AppColors.successBg,
              fg: question.isListening
                  ? AppColors.purpleChipFg
                  : AppColors.success,
            ),
            const Spacer(),
            if (selectedOption != null)
              TextButton.icon(
                onPressed: onClear,
                icon: const Icon(Icons.undo, size: 16),
                label: const Text('Bỏ chọn'),
                style: TextButton.styleFrom(
                  foregroundColor: AppColors.slate500,
                  textStyle: const TextStyle(fontSize: 11),
                ),
              ),
          ],
        ),
        const SizedBox(height: 12),
        if (question.part == 1) ...[
          _ImageQuestionMaterial(question: question),
          const SizedBox(height: 12),
          _AudioPromptCard(
            sourceUrl: question.audioUrl,
            title: 'Audio mô tả hình ảnh',
            description:
                'Nghe bốn câu mô tả và chọn câu phù hợp nhất với hình ảnh.',
          ),
        ] else if (question.part == 2) ...[
          _AudioPromptCard(
            sourceUrl: question.audioUrl,
            title: 'Audio câu hỏi – đáp án',
            description: 'Nghe câu hỏi hoặc phát biểu, sau đó chọn phản hồi phù hợp nhất.',
          ),
        ] else if (question.part == 3 || question.part == 4) ...[
          if (group != null)
            _AudioPromptCard(
              sourceUrl: group!.audioUrl,
              title: question.part == 3 ? 'Audio hội thoại' : 'Audio bài nói',
              description:
                  group!.instruction ??
                  'Nghe nội dung và trả lời các câu hỏi bên dưới.',
            ),
        ] else if (question.part == 6 || question.part == 7) ...[
          if (group != null)
            _ReadingMaterialCard(
              group: group!,
              part: question.part,
              highlightEnabled: highlightEnabled,
              highlightedSnippets: highlightedSnippets,
              onHighlightEnabledChanged: onHighlightEnabledChanged,
              onAddHighlight: onAddHighlight,
              onRemoveHighlight: onRemoveHighlight,
            ),
        ],
        if (question.questionText.trim().isNotEmpty) ...[
          const SizedBox(height: 14),
          AppCard(
            child: Text(
              question.questionText,
              style: const TextStyle(
                fontSize: 15,
                height: 1.5,
                fontWeight: FontWeight.w600,
                color: AppColors.slate900,
              ),
            ),
          ),
        ],
        const SizedBox(height: 16),
        const Text(
          'Chọn một đáp án',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w800,
            color: AppColors.slate900,
          ),
        ),
        const SizedBox(height: 10),
        ...question.options.map((option) {
          final selected = selectedOption == option.optionCode;
          final letterOnly = question.part == 1 || question.part == 2;
          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: AnswerOptionTile(
              letter: option.optionCode,
              text: letterOnly ? ' ' : option.optionText,
              state: selected ? OptionState.selected : OptionState.neutral,
              onTap: () => onSelect(option.optionCode),
            ),
          );
        }),
      ],
    );
  }
}

class _ImageQuestionMaterial extends StatelessWidget {
  const _ImageQuestionMaterial({required this.question});

  final TestAttemptQuestion question;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: ExamImageWidget(
        sourceUrl: question.imageUrl,
        width: double.infinity,
        height: 220,
        fit: BoxFit.contain,
        semanticLabel: 'Hình ảnh câu hỏi Part 1',
        errorMessage: 'Không thể tải hình ảnh câu hỏi.',
      ),
    );
  }
}

class _AudioPromptCard extends StatelessWidget {
  const _AudioPromptCard({
    required this.sourceUrl,
    required this.title,
    required this.description,
  });

  final String? sourceUrl;
  final String title;
  final String description;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      color: AppColors.purpleChipBg.withValues(alpha: 0.35),
      borderColor: AppColors.purpleChipFg.withValues(alpha: 0.18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: AppColors.purpleChipBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(
                  Icons.headphones,
                  color: AppColors.purpleChipFg,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        color: AppColors.slate900,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      description,
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.4,
                        color: AppColors.slate700,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          AudioPlayerWidget(sourceUrl: sourceUrl),
        ],
      ),
    );
  }
}

class _ReadingMaterialCard extends StatelessWidget {
  const _ReadingMaterialCard({
    required this.group,
    required this.part,
    required this.highlightEnabled,
    required this.highlightedSnippets,
    required this.onHighlightEnabledChanged,
    this.onAddHighlight,
    this.onRemoveHighlight,
  });

  final TestAttemptGroup group;
  final int part;
  final bool highlightEnabled;
  final List<String> highlightedSnippets;
  final ValueChanged<bool> onHighlightEnabledChanged;
  final ValueChanged<String>? onAddHighlight;
  final ValueChanged<String>? onRemoveHighlight;

  @override
  Widget build(BuildContext context) {
    final assets = [...group.assets]
      ..sort((a, b) => a.orderNo.compareTo(b.orderNo));

    final rawPassage = group.passageText;

    final passage = rawPassage == null || rawPassage.trim().isEmpty
        ? null
        : part == 6
        ? ReadingPassageWidget.formatPart6Passage(rawPassage)
        : rawPassage;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (group.instruction?.trim().isNotEmpty == true)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(
              group.instruction!,
              style: const TextStyle(fontSize: 12, color: AppColors.slate500),
            ),
          ),

        if (passage != null)
          AppCard(
            child: ReadingPassageWidget(
              data: passage,
              highlightEnabled: highlightEnabled,
              highlightedSnippets: highlightedSnippets,
              showHighlightControl: true,
              onHighlightEnabledChanged: onHighlightEnabledChanged,
              onAddHighlight: onAddHighlight,
              onRemoveHighlight: onRemoveHighlight,
            ),
          ),

        if (assets.isNotEmpty) ...[
          if (passage != null) const SizedBox(height: 10),
          ...assets.map(
            (asset) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _ReadingAssetCard(asset: asset),
            ),
          ),
        ],
      ],
    );
  }
}

class _ReadingAssetCard extends StatelessWidget {
  const _ReadingAssetCard({required this.asset});

  final TestAttemptGroupAsset asset;

  @override
  Widget build(BuildContext context) {
    if (asset.kind.toUpperCase() == 'IMAGE') {
      return AppCard(
        padding: EdgeInsets.zero,
        child: ExamImageWidget(
          sourceUrl: asset.publicUrl,
          width: double.infinity,
          fit: BoxFit.contain,
          semanticLabel: 'Hình ảnh tài liệu đọc hiểu',
          errorMessage: 'Không thể tải hình minh họa.',
          borderRadius: BorderRadius.circular(12),
        ),
      );
    }

    return AppCard(
      child: ReadingPassageWidget(
        data: asset.content ?? 'Tài liệu không có nội dung hiển thị.',
        showHighlightControl: false,
      ),
    );
  }
}
