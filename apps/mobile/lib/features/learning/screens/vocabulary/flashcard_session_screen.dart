import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/flashcard_session_dtos.dart';
import '../../models/learning_dtos.dart';
import '../../providers/flashcard_session_provider.dart';
import '../../widgets/vocabulary_audio_button.dart';
import 'flashcard_session_result_screen.dart';

class FlashcardSessionScreen extends StatefulWidget {
  const FlashcardSessionScreen({
    super.key,
    required this.topicId,
    required this.topicName,
    required this.mode,
    required this.limit,
    this.scope = 'SHARED',
  });

  final String topicId;
  final String topicName;
  final FlashcardSessionMode mode;
  final int limit;
  final String scope;

  @override
  State<FlashcardSessionScreen> createState() => _FlashcardSessionScreenState();
}

class _FlashcardSessionScreenState extends State<FlashcardSessionScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<FlashcardSessionProvider>().startSession(
        topicId: widget.topicId,
        topicName: widget.topicName,
        mode: widget.mode,
        limit: widget.limit,
        scope: widget.scope,
      );
    });
  }

  Future<void> _finish() async {
    final provider = context.read<FlashcardSessionProvider>();
    try {
      await provider.acknowledgeCompletedSession();
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Không thể xác nhận kết quả Session: $error')),
      );
    }
  }

  Future<void> _startAnother() async {
    final provider = context.read<FlashcardSessionProvider>();
    try {
      await provider.acknowledgeCompletedSession();
      if (!mounted) return;
      await provider.startSession(
        topicId: widget.topicId,
        topicName: widget.topicName,
        mode: widget.mode,
        limit: widget.limit,
        scope: widget.scope,
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Không thể tạo Session mới: $error')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<FlashcardSessionProvider>();
    if (provider.status == FlashcardSessionUiStatus.completed && provider.result != null) {
      return FlashcardSessionResultScreen(
        result: provider.result!,
        questions: provider.questions,
        onFinish: _finish,
        onRetry: _startAnother,
      );
    }

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(
          provider.resumedWithDifferentContext || provider.topicId != widget.topicId
              ? 'Tiếp tục Flashcard Session'
              : widget.topicName,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        actions: [
          if (provider.status == FlashcardSessionUiStatus.flashcards ||
              provider.status == FlashcardSessionUiStatus.quiz)
            Padding(
              padding: const EdgeInsets.only(right: 14),
              child: Center(
                child: Text(
                  provider.status == FlashcardSessionUiStatus.flashcards
                      ? '${provider.ratedCount}/${provider.cards.length}'
                      : '${provider.questionIndex + 1}/${provider.questions.length}',
                  style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.slate700),
                ),
              ),
            ),
        ],
      ),
      body: SafeArea(child: _buildBody(provider)),
    );
  }

  Widget _buildBody(FlashcardSessionProvider provider) {
    switch (provider.status) {
      case FlashcardSessionUiStatus.idle:
      case FlashcardSessionUiStatus.loading:
      case FlashcardSessionUiStatus.submitting:
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const CircularProgressIndicator(),
              const SizedBox(height: 14),
              Text(
                provider.status == FlashcardSessionUiStatus.submitting
                    ? 'Đang chấm kết quả trên máy chủ…'
                    : 'Đang tải Flashcard Session…',
                style: const TextStyle(color: AppColors.slate500),
              ),
            ],
          ),
        );
      case FlashcardSessionUiStatus.flashcards:
        return _buildFlashcards(provider);
      case FlashcardSessionUiStatus.quiz:
        return _buildQuiz(provider);
      case FlashcardSessionUiStatus.noEligibleCards:
      case FlashcardSessionUiStatus.unavailable:
      case FlashcardSessionUiStatus.error:
        return _buildFailure(provider);
      case FlashcardSessionUiStatus.completed:
        return const Center(child: CircularProgressIndicator());
    }
  }

  Widget _buildFailure(FlashcardSessionProvider provider) {
    final noEligible = provider.status == FlashcardSessionUiStatus.noEligibleCards;
    final unavailable = provider.status == FlashcardSessionUiStatus.unavailable;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              noEligible ? Icons.inbox_outlined : unavailable ? Icons.cloud_off : Icons.error_outline,
              size: 54,
              color: noEligible ? AppColors.warning : AppColors.danger,
            ),
            const SizedBox(height: 14),
            Text(
              provider.message ?? 'Không thể mở Flashcard Session.',
              textAlign: TextAlign.center,
              style: const TextStyle(color: AppColors.slate700, height: 1.45),
            ),
            const SizedBox(height: 18),
            if (!unavailable && !noEligible)
              FilledButton.icon(
                onPressed: provider.retry,
                icon: const Icon(Icons.refresh),
                label: const Text('Tải lại / khôi phục Session'),
              ),
            if (noEligible || unavailable)
              OutlinedButton(
                onPressed: () => Navigator.of(context).pop(false),
                child: const Text('Quay lại chủ đề'),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildFlashcards(FlashcardSessionProvider provider) {
    final card = provider.currentCard;
    if (card == null) return const Center(child: CircularProgressIndicator());
    final quality = provider.qualityFor(card.vocabularyId);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
      children: [
        if (provider.resumedExistingSession) _buildResumedSessionSummary(provider),
        Row(
          children: [
            const Expanded(child: Text('Giai đoạn 1 · Ôn từng Flashcard', style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.slate700))),
            Text('${provider.cardIndex + 1}/${provider.cards.length}', style: const TextStyle(color: AppColors.slate500)),
          ],
        ),
        const SizedBox(height: 9),
        ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(
            value: provider.cards.isEmpty ? 0 : provider.ratedCount / provider.cards.length,
            minHeight: 7,
            backgroundColor: AppColors.border,
          ),
        ),
        const SizedBox(height: 16),
        _FlashcardFace(key: ValueKey(card.vocabularyId), card: card),
        if (provider.message != null) ...[
          const SizedBox(height: 10),
          Text(provider.message!, style: const TextStyle(color: AppColors.danger)),
        ],
        const SizedBox(height: 16),
        const Text(
          'Bạn nhớ từ này ở mức nào?',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.slate900),
        ),
        const SizedBox(height: 10),
        if (quality != null)
          AppCard(
            color: AppColors.successBg,
            borderColor: AppColors.success,
            child: Row(
              children: [
                const Icon(Icons.check_circle, color: AppColors.success),
                const SizedBox(width: 8),
                Expanded(child: Text('Đã lưu đánh giá: ${_qualityLabel(quality)}', style: const TextStyle(color: AppColors.success, fontWeight: FontWeight.w700))),
              ],
            ),
          )
        else
          Row(
            children: [
              Expanded(child: _QualityButton(label: 'Chưa thuộc', detail: '1', color: AppColors.danger, onPressed: provider.isSavingReview ? null : () => _saveQuality(provider, 1))),
              const SizedBox(width: 8),
              Expanded(child: _QualityButton(label: 'Mơ hồ', detail: '3', color: AppColors.warning, onPressed: provider.isSavingReview ? null : () => _saveQuality(provider, 3))),
              const SizedBox(width: 8),
              Expanded(child: _QualityButton(label: 'Đã thuộc', detail: '5', color: AppColors.success, onPressed: provider.isSavingReview ? null : () => _saveQuality(provider, 5))),
            ],
          ),
        if (provider.isSavingReview) ...[
          const SizedBox(height: 10),
          const LinearProgressIndicator(minHeight: 3),
          const SizedBox(height: 6),
          const Text('Đang lưu đánh giá lên Backend…', style: TextStyle(fontSize: 12, color: AppColors.slate500)),
        ],
        const SizedBox(height: 18),
        if (quality != null)
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: provider.isSavingReview ? null : provider.goToNextCard,
              icon: Icon(provider.isLastCard ? Icons.quiz_outlined : Icons.arrow_forward),
              label: Text(provider.isLastCard ? 'Bắt đầu Quiz' : 'Thẻ tiếp theo'),
            ),
          ),
      ],
    );
  }

  Widget _buildResumedSessionSummary(FlashcardSessionProvider provider) {
    final modeLabel = switch (provider.mode) {
      FlashcardSessionMode.newWords => 'Từ mới (NEW)',
      FlashcardSessionMode.review => 'Ôn tập (REVIEW)',
      null => 'Không xác định',
    };
    final scopeLabel = provider.scope == 'PERSONAL' ? 'Cá nhân' : 'Chia sẻ';
    final actualTopicLabel = provider.topicId == widget.topicId
        ? widget.topicName
        : (provider.topicId ?? 'Không xác định');
    final requestedModeLabel = switch (provider.requestedMode) {
      FlashcardSessionMode.newWords => 'Từ mới (NEW)',
      FlashcardSessionMode.review => 'Ôn tập (REVIEW)',
      null => 'Không xác định',
    };
    final requestedScopeLabel =
        provider.requestedScope == 'PERSONAL' ? 'Cá nhân' : 'Chia sẻ';
    final hasDifferentContext = provider.resumedWithDifferentContext;

    return AppCard(
      color: AppColors.warningBg,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            hasDifferentContext
                ? 'Đang tiếp tục phiên học chưa hoàn tất'
                : 'Đã khôi phục phiên học chưa hoàn tất',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              color: AppColors.slate900,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Chủ đề thực tế: $actualTopicLabel. '
            'Phiên thực tế: $scopeLabel · $modeLabel · '
            '${provider.cards.length} thẻ. '
            'Lựa chọn vừa chọn: $requestedScopeLabel · '
            '$requestedModeLabel · ${provider.requestedLimit} thẻ.',
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.slate700,
              height: 1.4,
            ),
          ),
          if (provider.topicId != widget.topicId) ...[
            const SizedBox(height: 4),
            const Text(
              'Phiên đang hoạt động thuộc một chủ đề khác với chủ đề bạn vừa chọn. '
              'Ứng dụng tiếp tục phiên cũ để không tạo giao dịch học thứ hai.',
              style: TextStyle(
                fontSize: 12,
                color: AppColors.slate700,
                height: 1.4,
              ),
            ),
          ] else if (hasDifferentContext) ...[
            const SizedBox(height: 4),
            const Text(
              'Phiên đang hoạt động có chủ đề, chế độ hoặc phạm vi khác với lựa chọn vừa chọn. '
              'Thông tin bên trên phản ánh phiên thực tế trên máy chủ.',
              style: TextStyle(
                fontSize: 12,
                color: AppColors.slate700,
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _saveQuality(FlashcardSessionProvider provider, int quality) async {
    try {
      await provider.rateCurrentCard(quality);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Chưa lưu được đánh giá. Hãy thử lại trước khi chuyển thẻ.')),
      );
    }
  }

  Widget _buildQuiz(FlashcardSessionProvider provider) {
    final question = provider.currentQuestion;
    if (question == null) return const Center(child: CircularProgressIndicator());
    final selected = provider.answerFor(question.questionId);
    LearningVocabularyDto? vocabulary;
    for (final item in provider.cards) {
      if (item.vocabularyId == question.vocabularyId) {
        vocabulary = item;
        break;
      }
    }
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
      children: [
        if (provider.resumedExistingSession) _buildResumedSessionSummary(provider),
        Row(
          children: [
            const Expanded(child: Text('Giai đoạn 2 · Kiểm tra ghi nhớ', style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.slate700))),
            Text('${provider.questionIndex + 1}/${provider.questions.length}', style: const TextStyle(color: AppColors.slate500)),
          ],
        ),
        const SizedBox(height: 9),
        ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(
            value: (provider.questionIndex + 1) / provider.questions.length,
            minHeight: 7,
            backgroundColor: AppColors.border,
          ),
        ),
        const SizedBox(height: 16),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Câu ${provider.questionIndex + 1}', style: const TextStyle(color: AppColors.slate500, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              Text(question.prompt, style: const TextStyle(fontSize: 21, height: 1.35, fontWeight: FontWeight.w800, color: AppColors.slate900)),
              if (vocabulary != null && question.direction == FlashcardQuizDirection.meaningConfirmation) ...[
                const SizedBox(height: 10),
                Text(vocabulary.word, style: const TextStyle(color: AppColors.slate500)),
              ],
            ],
          ),
        ),
        const SizedBox(height: 14),
        ...question.options.map((option) => Padding(
          padding: const EdgeInsets.only(bottom: 9),
          child: _QuizOptionTile(
            code: option.code,
            text: option.text,
            selected: selected == option.code,
            onTap: () => provider.selectAnswer(option.code),
          ),
        )),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: provider.questionIndex == 0 ? null : provider.goToPreviousQuestion,
                child: const Text('Câu trước'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: FilledButton(
                onPressed: selected == null
                    ? null
                    : provider.isLastQuestion
                        ? (provider.canSubmit ? provider.submitQuiz : null)
                        : provider.goToNextQuestion,
                child: Text(provider.isLastQuestion ? 'Nộp bài' : 'Câu tiếp theo'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text('${provider.answeredCount}/${provider.questions.length} câu đã chọn đáp án', textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: AppColors.slate500)),
      ],
    );
  }
}

class _FlashcardFace extends StatefulWidget {
  const _FlashcardFace({super.key, required this.card});
  final LearningVocabularyDto card;

  @override
  State<_FlashcardFace> createState() => _FlashcardFaceState();
}

class _FlashcardFaceState extends State<_FlashcardFace> {
  bool _showMeaning = false;

  @override
  Widget build(BuildContext context) {
    final card = widget.card;
    return GestureDetector(
      onTap: () => setState(() => _showMeaning = !_showMeaning),
      child: AnimatedSwitcher(
        duration: const Duration(milliseconds: 220),
        child: AppCard(
          key: ValueKey(_showMeaning),
          padding: const EdgeInsets.all(22),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(_showMeaning ? 'NGHĨA TỪ VỰNG' : 'TỪ VỰNG', style: const TextStyle(fontSize: 11, letterSpacing: 1.2, fontWeight: FontWeight.w800, color: AppColors.slate500)),
              const SizedBox(height: 18),
              if (!_showMeaning) ...[
                Text(card.word, textAlign: TextAlign.center, style: const TextStyle(fontSize: 30, height: 1.2, fontWeight: FontWeight.w800, color: AppColors.brand)),
                if (card.phonetic.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(card.phonetic, style: const TextStyle(fontSize: 15, color: AppColors.slate500)),
                ],
                if (card.partOfSpeech.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Chip(label: Text(card.partOfSpeech), backgroundColor: AppColors.blueChipBg),
                ],
                if (card.imageUrl.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: Image.network(
                      card.imageUrl,
                      height: 150,
                      width: double.infinity,
                      fit: BoxFit.contain,
                      errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                    ),
                  ),
                ],
                if (card.audioUrl.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  VocabularyAudioButton(
                    key: ValueKey(card.audioUrl),
                    url: card.audioUrl,
                    word: card.word,
                    compact: true,
                  ),
                ],
              ] else ...[
                Text(card.definition, textAlign: TextAlign.center, style: const TextStyle(fontSize: 22, height: 1.4, fontWeight: FontWeight.w700, color: AppColors.slate900)),
                if (card.englishDefinition.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  Text(card.englishDefinition, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, height: 1.45, color: AppColors.slate700)),
                ],
                if (card.example.isNotEmpty) ...[
                  const SizedBox(height: 18),
                  Text(card.example, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, height: 1.45, fontStyle: FontStyle.italic, color: AppColors.slate500)),
                ],
              ],
              const SizedBox(height: 18),
              const Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.touch_app_outlined, size: 16, color: AppColors.slate400),
                  SizedBox(width: 6),
                  Text('Chạm để lật thẻ', style: TextStyle(fontSize: 12, color: AppColors.slate400)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _QualityButton extends StatelessWidget {
  const _QualityButton({required this.label, required this.detail, required this.color, required this.onPressed});
  final String label;
  final String detail;
  final Color color;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => OutlinedButton(
    onPressed: onPressed,
    style: OutlinedButton.styleFrom(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 5),
      foregroundColor: color,
      side: BorderSide(color: color.withValues(alpha: 0.55)),
    ),
    child: Column(
      children: [
        Text(detail, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        const SizedBox(height: 3),
        Text(label, textAlign: TextAlign.center, style: const TextStyle(fontSize: 11)),
      ],
    ),
  );
}

class _QuizOptionTile extends StatelessWidget {
  const _QuizOptionTile({required this.code, required this.text, required this.selected, required this.onTap});
  final String code;
  final String text;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: selected ? AppColors.blueChipBg : Colors.white,
    borderRadius: BorderRadius.circular(12),
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: selected ? AppColors.brand : AppColors.border, width: selected ? 1.5 : 1),
        ),
        child: Row(
          children: [
            CircleAvatar(
              radius: 14,
              backgroundColor: selected ? AppColors.brand : AppColors.slate50,
              child: Text(code, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: selected ? Colors.white : AppColors.slate700)),
            ),
            const SizedBox(width: 12),
            Expanded(child: Text(text, style: const TextStyle(fontSize: 14, color: AppColors.slate900))),
            if (selected) const Icon(Icons.check_circle, color: AppColors.brand),
          ],
        ),
      ),
    ),
  );
}

String _qualityLabel(int quality) => switch (quality) {
  1 => 'Chưa thuộc',
  3 => 'Mơ hồ',
  5 => 'Đã thuộc',
  _ => 'Đã đánh giá',
};
