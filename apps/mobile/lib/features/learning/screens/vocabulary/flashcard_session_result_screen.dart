import 'package:flutter/material.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/flashcard_session_dtos.dart';

class FlashcardSessionResultScreen extends StatelessWidget {
  const FlashcardSessionResultScreen({
    super.key,
    required this.result,
    required this.questions,
    required this.onFinish,
    this.onRetry,
    this.isFinishing = false,
  });

  final FlashcardSessionResultDto result;
  final List<FlashcardSessionQuestionDto> questions;
  final VoidCallback onFinish;
  final VoidCallback? onRetry;
  final bool isFinishing;

  @override
  Widget build(BuildContext context) {
    final questionById = {for (final item in questions) item.questionId: item};
    final correct = result.quizScore;
    final total = result.quizTotal;
    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 22, 16, 28),
          children: [
            const SizedBox(height: 12),
            Center(
              child: Column(
                children: [
                  const Icon(
                    Icons.emoji_events_rounded,
                    size: 62,
                    color: AppColors.amber,
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Kết quả Flashcard Session',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                      color: AppColors.slate900,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '$correct/$total câu đúng',
                    style: const TextStyle(
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                      color: AppColors.brand,
                    ),
                  ),
                  Text(
                    'Độ chính xác ${(correct / total * 100).round()}%',
                    style: const TextStyle(color: AppColors.slate500),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),
            const Text(
              'Chi tiết câu trả lời',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w800,
                color: AppColors.slate900,
              ),
            ),
            const SizedBox(height: 10),
            ...result.answers.asMap().entries.map((entry) {
              final index = entry.key + 1;
              final answer = entry.value;
              final question = questionById[answer.questionId];
              final selectedText = _optionText(question, answer.selectedOption);
              final correctText = _optionText(question, answer.correctOption);
              return Padding(
                padding: const EdgeInsets.only(bottom: 9),
                child: AppCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              '$index. ${question?.prompt ?? 'Câu hỏi'}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.slate900,
                              ),
                            ),
                          ),
                          Icon(
                            answer.isCorrect
                                ? Icons.check_circle
                                : Icons.cancel,
                            color: answer.isCorrect
                                ? AppColors.success
                                : AppColors.danger,
                          ),
                        ],
                      ),
                      const SizedBox(height: 9),
                      Text(
                        'Bạn chọn: $selectedText',
                        style: TextStyle(
                          color: answer.isCorrect
                              ? AppColors.success
                              : AppColors.danger,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Đáp án đúng: $correctText',
                        style: const TextStyle(
                          color: AppColors.success,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }),
            const SizedBox(height: 14),
            if (onRetry != null) ...[
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: isFinishing ? null : onRetry,
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('Tạo Session mới'),
                ),
              ),
              const SizedBox(height: 8),
            ],
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: isFinishing ? null : onFinish,
                child: isFinishing
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Hoàn tất và quay lại chủ đề'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

String _optionText(FlashcardSessionQuestionDto? question, String code) {
  if (question == null) return code;
  for (final option in question.options) {
    if (option.code == code) return option.text;
  }
  return code;
}
