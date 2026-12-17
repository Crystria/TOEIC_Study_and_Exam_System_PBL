import 'dart:async';

import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';

import '../../../theme/app_colors.dart';

/// Shared pronunciation player used by both flashcards and vocabulary detail.
class VocabularyAudioButton extends StatefulWidget {
  const VocabularyAudioButton({
    super.key,
    required this.url,
    required this.word,
    this.compact = false,
  });

  final String url;
  final String word;
  final bool compact;

  @override
  State<VocabularyAudioButton> createState() => _VocabularyAudioButtonState();
}

class _VocabularyAudioButtonState extends State<VocabularyAudioButton> {
  final AudioPlayer _player = AudioPlayer();
  StreamSubscription<PlayerState>? _subscription;
  bool _isBusy = false;
  bool _isPlaying = false;
  String? _loadedUrl;
  String? _error;

  static const String _errorMessage =
      'Không thể phát âm thanh. Bạn vẫn có thể học qua văn bản.';

  @override
  void initState() {
    super.initState();
    _subscription = _player.playerStateStream.listen((state) {
      if (!mounted) return;
      setState(() {
        _isPlaying =
            state.playing && state.processingState != ProcessingState.completed;
      });
    });
  }

  @override
  void didUpdateWidget(covariant VocabularyAudioButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url) {
      _loadedUrl = null;
      _error = null;
      _isPlaying = false;
      unawaited(_player.stop().catchError((Object error) {}));
    }
  }

  @override
  void dispose() {
    _subscription?.cancel();
    _player.dispose();
    super.dispose();
  }

  Future<void> _togglePlayback() async {
    if (_isBusy) return;

    setState(() {
      _isBusy = true;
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
            _handlePlaybackError();
          }),
        );
      }
    } catch (_) {
      _handlePlaybackError();
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  void _handlePlaybackError() {
    if (!mounted) return;
    setState(() {
      _isPlaying = false;
      _error = _errorMessage;
    });
    if (widget.compact) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(const SnackBar(content: Text('Không thể phát âm thanh của từ này.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.compact) {
      return OutlinedButton.icon(
        onPressed: _isBusy ? null : _togglePlayback,
        icon: _isBusy
            ? const SizedBox(
                width: 16,
                height: 16,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : Icon(_isPlaying ? Icons.pause : Icons.volume_up),
        label: Text(_isPlaying ? 'Tạm dừng ${widget.word}' : 'Nghe phát âm'),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            IconButton.filled(
              onPressed: _isBusy ? null : _togglePlayback,
              icon: Icon(_isPlaying ? Icons.pause : Icons.play_arrow),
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
            if (_isBusy)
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
}
