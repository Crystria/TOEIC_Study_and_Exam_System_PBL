import 'package:flutter/material.dart';

import '../../../../theme/app_colors.dart';
import '../../models/flashcard_session_dtos.dart';

class FlashcardSessionStartConfig {
  const FlashcardSessionStartConfig({required this.mode, required this.limit});
  final FlashcardSessionMode mode;
  final int limit;
}

Future<FlashcardSessionStartConfig?> showFlashcardSessionStartDialog({
  required BuildContext context,
}) {
  return showDialog<FlashcardSessionStartConfig>(
    context: context,
    builder: (_) => const FlashcardSessionStartDialog(),
  );
}

class FlashcardSessionStartDialog extends StatefulWidget {
  const FlashcardSessionStartDialog({super.key});

  @override
  State<FlashcardSessionStartDialog> createState() =>
      _FlashcardSessionStartDialogState();
}

class _FlashcardSessionStartDialogState
    extends State<FlashcardSessionStartDialog> {
  FlashcardSessionMode _mode = FlashcardSessionMode.newWords;
  double _limit = 10;

  @override
  Widget build(BuildContext context) {
    final limit = _limit.round();
    return AlertDialog(
      title: const Text('Bắt đầu Flashcard Session'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Chọn nhóm từ vựng'),
          const SizedBox(height: 8),
          RadioListTile<FlashcardSessionMode>(
            contentPadding: EdgeInsets.zero,
            value: FlashcardSessionMode.newWords,
            groupValue: _mode,
            onChanged: (value) => setState(() => _mode = value!),
            title: const Text('Từ mới'),
            subtitle: const Text('Các từ chưa có tiến trình học.'),
          ),
          RadioListTile<FlashcardSessionMode>(
            contentPadding: EdgeInsets.zero,
            value: FlashcardSessionMode.review,
            groupValue: _mode,
            onChanged: (value) => setState(() => _mode = value!),
            title: const Text('Ôn tập'),
            subtitle: const Text('Các từ đến hạn ôn hôm nay.'),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              const Expanded(child: Text('Số lượng thẻ')),
              Text(
                '$limit thẻ',
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ],
          ),
          Slider(
            value: _limit,
            min: 1,
            max: 50,
            divisions: 49,
            label: '$limit',
            onChanged: (value) => setState(() => _limit = value),
          ),
          const Text(
            'Có thể chọn từ 1 đến 50 thẻ. Mặc định là 10 thẻ.',
            style: TextStyle(fontSize: 12, color: AppColors.slate500),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Hủy'),
        ),
        FilledButton(
          onPressed: () =>
              Navigator.of(context)
                  .pop(FlashcardSessionStartConfig(mode: _mode, limit: limit)),
          child: const Text('Bắt đầu'),
        ),
      ],
    );
  }
}
