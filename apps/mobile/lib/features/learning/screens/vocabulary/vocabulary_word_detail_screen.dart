import 'dart:async';

import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/student_vocabulary_models.dart';
import '../../providers/student_vocabulary_library_provider.dart';

class VocabularyWordDetailScreen extends StatefulWidget {
  const VocabularyWordDetailScreen({
    super.key,
    required this.topicId,
    required this.wordId,
  });

  final String topicId;
  final String wordId;

  @override
  State<VocabularyWordDetailScreen> createState() =>
      _VocabularyWordDetailScreenState();
}

class _VocabularyWordDetailScreenState
    extends State<VocabularyWordDetailScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<StudentVocabularyLibraryProvider>().loadWord(
        topicId: widget.topicId,
        wordId: widget.wordId,
      );
    });
  }

  Future<void> _toggleFavorite(StudentVocabularyWord word) async {
    try {
      await context.read<StudentVocabularyLibraryProvider>().setWordFavorite(
        wordId: word.id,
        favorite: !word.favorite,
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Không thể cập nhật từ yêu thích.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<StudentVocabularyLibraryProvider>();
    final word = provider.word?.id == widget.wordId ? provider.word : null;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(word?.word ?? 'Chi tiết từ vựng'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        actions: [
          if (word != null)
            IconButton(
              tooltip: word.favorite ? 'Bỏ yêu thích' : 'Thêm yêu thích',
              onPressed: provider.favoriteWordPendingIds.contains(word.id)
                  ? null
                  : () => _toggleFavorite(word),
              icon: Icon(
                word.favorite ? Icons.favorite : Icons.favorite_border,
                color: word.favorite ? AppColors.danger : AppColors.slate500,
              ),
            ),
        ],
      ),
      body:
          provider.wordStatus == VocabularyLibraryLoadStatus.loading &&
              word == null
          ? const Center(child: CircularProgressIndicator())
          : provider.wordStatus == VocabularyLibraryLoadStatus.error &&
                word == null
          ? _ErrorView(
              message: provider.wordError ?? 'Không thể tải chi tiết từ.',
              onRetry: () => provider.loadWord(
                topicId: widget.topicId,
                wordId: widget.wordId,
              ),
            )
          : word == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                if (provider.wordViewError != null)
                  AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          provider.wordViewError!,
                          style: const TextStyle(color: AppColors.danger),
                        ),
                        TextButton(
                          onPressed: provider.retryWordView,
                          child: const Text('Thử lưu trạng thái đã xem'),
                        ),
                      ],
                    ),
                  ),
                AppCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        word.word,
                        style: const TextStyle(
                          fontSize: 30,
                          fontWeight: FontWeight.w800,
                          color: AppColors.brand,
                        ),
                      ),
                      if (word.phonetic.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(
                          word.phonetic,
                          style: const TextStyle(
                            fontSize: 15,
                            color: AppColors.slate500,
                          ),
                        ),
                      ],
                      if (word.partOfSpeech.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: Chip(
                            label: Text(word.partOfSpeech),
                            backgroundColor: AppColors.blueChipBg,
                            labelStyle: const TextStyle(
                              color: AppColors.blueChipFg,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _StatusChip(
                            label: word.learned ? 'Đã học' : 'Chưa học',
                          ),
                          if (word.viewed || provider.wordViewError == null)
                            const _StatusChip(label: 'Đã xem'),
                          if (word.quality != null)
                            _StatusChip(label: _qualityLabel(word.quality!)),
                        ],
                      ),
                      if (word.imageUrl != null) ...[
                        const SizedBox(height: 18),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: Image.network(
                            word.imageUrl!,
                            width: double.infinity,
                            height: 190,
                            fit: BoxFit.contain,
                            errorBuilder: (_, __, ___) =>
                                const SizedBox.shrink(),
                          ),
                        ),
                      ],
                      const SizedBox(height: 22),
                      const _SectionLabel('NGHĨA TIẾNG VIỆT'),
                      const SizedBox(height: 6),
                      Text(
                        word.definition,
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                          color: AppColors.slate900,
                        ),
                      ),
                      if (word.englishDefinition.isNotEmpty) ...[
                        const SizedBox(height: 18),
                        const _SectionLabel('ĐỊNH NGHĨA TIẾNG ANH'),
                        const SizedBox(height: 6),
                        Text(
                          word.englishDefinition,
                          style: const TextStyle(
                            fontSize: 15,
                            height: 1.5,
                            color: AppColors.slate700,
                          ),
                        ),
                      ],
                      if (word.example.isNotEmpty) ...[
                        const SizedBox(height: 18),
                        const _SectionLabel('VÍ DỤ'),
                        const SizedBox(height: 6),
                        Text(
                          word.example,
                          style: const TextStyle(
                            fontSize: 15,
                            height: 1.5,
                            fontStyle: FontStyle.italic,
                            color: AppColors.slate700,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                if (word.audioUrl != null) ...[
                  const SizedBox(height: 12),
                  AppCard(
                    child: _AudioPlaybackButton(
                      key: ValueKey(word.audioUrl),
                      url: word.audioUrl!,
                      word: word.word,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () => _toggleFavorite(word),
                  icon: Icon(
                    word.favorite ? Icons.favorite : Icons.favorite_border,
                  ),
                  label: Text(
                    word.favorite ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích',
                  ),
                ),
              ],
            ),
    );
  }
}

class _AudioPlaybackButton extends StatefulWidget {
  const _AudioPlaybackButton({
    super.key,
    required this.url,
    required this.word,
  });

  final String url;
  final String word;

  @override
  State<_AudioPlaybackButton> createState() => _AudioPlaybackButtonState();
}

class _AudioPlaybackButtonState extends State<_AudioPlaybackButton> {
  final AudioPlayer _player = AudioPlayer();
  StreamSubscription<PlayerState>? _subscription;
  bool _playing = false;
  bool _loading = false;
  String? _loadedUrl;
  String? _error;

  @override
  void initState() {
    super.initState();
    _subscription = _player.playerStateStream.listen((state) {
      if (!mounted) return;
      setState(() {
        _playing = state.playing;
        if (state.processingState == ProcessingState.completed) {
          _playing = false;
        }
      });
    });
  }

  @override
  void dispose() {
    _subscription?.cancel();
    _player.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (_player.playing) {
        await _player.pause();
      } else {
        if (_loadedUrl != widget.url) {
          await _player.setUrl(widget.url);
          _loadedUrl = widget.url;
        }
        if (_player.processingState == ProcessingState.completed) {
          await _player.seek(Duration.zero);
        }
        unawaited(
          _player.play().catchError((Object error) {
            if (!mounted) return;
            setState(() {
              _playing = false;
              _error =
                  'Không thể phát âm thanh. Bạn vẫn có thể học qua văn bản.';
            });
          }),
        );
      }
    } catch (_) {
      _error = 'Không thể phát âm thanh. Bạn vẫn có thể học qua văn bản.';
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Row(
        children: [
          IconButton.filled(
            onPressed: _loading ? null : _toggle,
            icon: Icon(_playing ? Icons.pause : Icons.play_arrow),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'Nghe phát âm: ${widget.word}',
              style: const TextStyle(
                fontWeight: FontWeight.w600,
                color: AppColors.slate900,
              ),
            ),
          ),
          if (_loading)
            const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
        ],
      ),
      if (_error != null)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(
            _error!,
            style: const TextStyle(color: AppColors.danger, fontSize: 12),
          ),
        ),
    ],
  );
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel(this.label);

  final String label;

  @override
  Widget build(BuildContext context) => Text(
    label,
    style: const TextStyle(
      fontSize: 11,
      letterSpacing: 0.6,
      fontWeight: FontWeight.w800,
      color: AppColors.slate400,
    ),
  );
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) => Chip(
    visualDensity: VisualDensity.compact,
    label: Text(label),
    backgroundColor: AppColors.slate50,
    side: const BorderSide(color: AppColors.border),
  );
}

String _qualityLabel(int quality) => switch (quality) {
  5 => 'Đã thuộc',
  >= 3 => 'Mơ hồ',
  _ => 'Chưa thuộc',
};

class _ErrorView extends StatelessWidget {
  const _ErrorView({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 10),
          ElevatedButton(onPressed: onRetry, child: const Text('Thử lại')),
        ],
      ),
    ),
  );
}
