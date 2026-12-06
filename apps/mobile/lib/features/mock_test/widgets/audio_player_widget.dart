import 'dart:async';

import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';

import '../../../core/utils/media_url_resolver.dart';
import '../../../theme/app_colors.dart';

class AudioPlayerWidget extends StatefulWidget {
  const AudioPlayerWidget({super.key, required this.sourceUrl});

  final String? sourceUrl;

  @override
  State<AudioPlayerWidget> createState() => _AudioPlayerWidgetState();
}

class _AudioPlayerWidgetState extends State<AudioPlayerWidget> {
  late final AudioPlayer _player;
  late final StreamSubscription<PlayerException> _errorSubscription;

  String? _loadedUrl;
  String? _errorMessage;

  bool _isLoading = false;

  int _sourceGeneration = 0;

  // Playback settings.
  double _playbackSpeed = 1.0;
  double _volume = 1.0;
  double _previousVolume = 1.0;

  // Used while dragging the timeline.
  double? _dragPositionMs;

  static const List<double> _availableSpeeds = [0.8, 1.0, 1.2];

  @override
  void initState() {
    super.initState();

    _player = AudioPlayer();

    _errorSubscription = _player.errorStream.listen((_) {
      _showPlaybackError(_sourceGeneration);
    });
  }

  @override
  void didUpdateWidget(covariant AudioPlayerWidget oldWidget) {
    super.didUpdateWidget(oldWidget);

    if (oldWidget.sourceUrl != widget.sourceUrl) {
      final generation = ++_sourceGeneration;

      _loadedUrl = null;
      _errorMessage = null;
      _dragPositionMs = null;
      _isLoading = true;

      unawaited(_resetPlayer(generation));
    }
  }

  Future<void> _resetPlayer(int generation) async {
    try {
      await _player.stop();
    } catch (_) {
      // Ignore errors while stopping the previous source.
    }

    if (!mounted || generation != _sourceGeneration) {
      return;
    }

    setState(() {
      _isLoading = false;
    });
  }

  void _showPlaybackError(int generation) {
    if (!mounted || generation != _sourceGeneration) {
      return;
    }

    setState(() {
      _isLoading = false;
      _errorMessage =
          'Không thể phát audio. '
          'Hãy kiểm tra kết nối hoặc thử lại.';
    });
  }

  Future<void> _togglePlayback() async {
    if (_isLoading) return;

    if (_player.playing) {
      try {
        await _player.pause();
      } catch (_) {
        _showPlaybackError(_sourceGeneration);
      }
      return;
    }

    await _prepareAndPlay();
  }

  Future<void> _prepareAndPlay({bool restart = false}) async {
    final rawUrl = widget.sourceUrl?.trim();

    if (rawUrl == null || rawUrl.isEmpty || _isLoading) {
      return;
    }

    final generation = _sourceGeneration;

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final resolvedUrl = MediaUrlResolver.resolve(rawUrl);

      // Load only when the source changes.
      if (_loadedUrl != resolvedUrl) {
        await _player.setUrl(resolvedUrl);

        if (!_isCurrentGeneration(generation)) return;

        _loadedUrl = resolvedUrl;
      }

      // Apply the selected playback settings.
      await _player.setSpeed(_playbackSpeed);
      await _player.setVolume(_volume);

      if (!_isCurrentGeneration(generation)) return;

      // Restart when requested or when the audio has ended.
      if (restart || _player.processingState == ProcessingState.completed) {
        if (_player.playing) {
          await _player.pause();
        }

        await _player.seek(Duration.zero);
      }

      if (!_isCurrentGeneration(generation)) return;

      setState(() {
        _isLoading = false;
      });

      // Do not await: play() completes when playback ends.
      unawaited(_startPlayback(generation));
    } catch (_) {
      _showPlaybackError(generation);
    }
  }

  Future<void> _startPlayback(int generation) async {
    try {
      await _player.play();
    } catch (_) {
      _showPlaybackError(generation);
    }
  }

  // Replay from the beginning.
  Future<void> _replayFromStart() async {
    await _prepareAndPlay(restart: true);
  }

  // Seek to a selected position.
  Future<void> _seekTo(double positionMs, int durationMs) async {
    if (_loadedUrl == null || durationMs <= 0) return;

    final safePosition = positionMs.round().clamp(0, durationMs);

    try {
      await _player.seek(Duration(milliseconds: safePosition));
    } catch (_) {
      _showPlaybackError(_sourceGeneration);
    }
  }

  // Change playback speed.
  Future<void> _setPlaybackSpeed(double speed) async {
    if (!_availableSpeeds.contains(speed)) return;

    setState(() {
      _playbackSpeed = speed;
    });

    // Store the setting and apply it when audio is loaded.
    if (_loadedUrl == null) return;

    try {
      await _player.setSpeed(speed);
    } catch (_) {
      _showPlaybackError(_sourceGeneration);
    }
  }

  // Change volume.
  Future<void> _setVolume(double value) async {
    final safeVolume = value.clamp(0.0, 1.0).toDouble();

    if (safeVolume > 0) {
      _previousVolume = safeVolume;
    }

    setState(() {
      _volume = safeVolume;
    });

    if (_loadedUrl == null) return;

    try {
      await _player.setVolume(safeVolume);
    } catch (_) {
      _showPlaybackError(_sourceGeneration);
    }
  }

  // Toggle mute / unmute.
  void _toggleMute() {
    if (_volume > 0) {
      _previousVolume = _volume;
      unawaited(_setVolume(0));
    } else {
      final restoredVolume = _previousVolume > 0 ? _previousVolume : 1.0;

      unawaited(_setVolume(restoredVolume));
    }
  }

  bool _isCurrentGeneration(int generation) {
    return mounted && generation == _sourceGeneration;
  }

  String _formatDuration(Duration? duration) {
    if (duration == null) return '--:--';

    final totalSeconds = duration.inSeconds < 0 ? 0 : duration.inSeconds;

    final hours = totalSeconds ~/ 3600;
    final minutes = (totalSeconds % 3600) ~/ 60;
    final seconds = totalSeconds % 60;

    final mm = minutes.toString().padLeft(2, '0');
    final ss = seconds.toString().padLeft(2, '0');

    if (hours > 0) {
      final hh = hours.toString().padLeft(2, '0');
      return '$hh:$mm:$ss';
    }

    return '$mm:$ss';
  }

  String _speedLabel(double speed) {
    if (speed == 1.0) return '1×';
    return '${speed.toStringAsFixed(1)}×';
  }

  IconData _volumeIcon() {
    if (_volume <= 0) {
      return Icons.volume_off_rounded;
    }

    if (_volume < 0.5) {
      return Icons.volume_down_rounded;
    }

    return Icons.volume_up_rounded;
  }

  String _getStatusText(PlayerState state, bool hasSource) {
    if (!hasSource) {
      return 'Chưa có tệp audio cho câu hỏi này.';
    }

    if (_errorMessage != null) {
      return 'Không thể phát audio.';
    }

    if (_isLoading ||
        state.processingState == ProcessingState.loading ||
        state.processingState == ProcessingState.buffering) {
      return 'Đang tải audio...';
    }

    if (state.playing) {
      return 'Đang phát audio...';
    }

    if (state.processingState == ProcessingState.completed) {
      return 'Đã phát xong. Nhấn Phát để nghe lại.';
    }

    if (_loadedUrl != null) {
      return 'Audio đã tạm dừng. Nhấn Phát để tiếp tục.';
    }

    return 'Nhấn Phát để nghe audio.';
  }

  @override
  void dispose() {
    _sourceGeneration++;

    unawaited(_errorSubscription.cancel());
    unawaited(_player.dispose());

    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final hasSource = widget.sourceUrl?.trim().isNotEmpty == true;

    return StreamBuilder<PlayerState>(
      stream: _player.playerStateStream,
      initialData: _player.playerState,
      builder: (context, playerSnapshot) {
        final state = playerSnapshot.data ?? _player.playerState;

        final isBusy =
            _isLoading ||
            state.processingState == ProcessingState.loading ||
            state.processingState == ProcessingState.buffering;

        return StreamBuilder<Duration?>(
          stream: _player.durationStream,
          initialData: _player.duration,
          builder: (context, durationSnapshot) {
            final duration = durationSnapshot.data;
            final durationMs = duration?.inMilliseconds ?? 0;

            final canSeek = hasSource && durationMs > 0;

            final maxPosition = durationMs > 0 ? durationMs.toDouble() : 1.0;

            return StreamBuilder<Duration>(
              stream: _player.positionStream,
              initialData: _player.position,
              builder: (context, positionSnapshot) {
                final actualPositionMs =
                    positionSnapshot.data?.inMilliseconds ?? 0;

                final displayedPositionMs =
                    (_dragPositionMs ?? actualPositionMs)
                        .clamp(0.0, maxPosition)
                        .toDouble();

                final displayedPosition = Duration(
                  milliseconds: displayedPositionMs.round(),
                );

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Playback status and play / pause.
                    Row(
                      children: [
                        SizedBox(
                          width: 44,
                          height: 44,
                          child: isBusy
                              ? const Padding(
                                  padding: EdgeInsets.all(10),
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2.5,
                                    valueColor: AlwaysStoppedAnimation<Color>(
                                      AppColors.purpleChipFg,
                                    ),
                                  ),
                                )
                              : IconButton(
                                  tooltip: state.playing ? 'Tạm dừng' : 'Phát',
                                  onPressed: hasSource
                                      ? () => unawaited(_togglePlayback())
                                      : null,
                                  icon: Icon(
                                    state.playing
                                        ? Icons.pause_circle_filled
                                        : Icons.play_circle_fill,
                                    size: 34,
                                  ),
                                  color: AppColors.purpleChipFg,
                                  disabledColor: AppColors.slate400,
                                  padding: EdgeInsets.zero,
                                ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _getStatusText(state, hasSource),
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: AppColors.slate500,
                                ),
                              ),
                              if (_errorMessage != null) ...[
                                const SizedBox(height: 4),
                                Text(
                                  _errorMessage!,
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: Theme.of(context).colorScheme.error,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 6),

                    // Timeline.
                    Row(
                      children: [
                        SizedBox(
                          width: 40,
                          child: Text(
                            _formatDuration(displayedPosition),
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w600,
                              color: AppColors.slate500,
                            ),
                          ),
                        ),
                        Expanded(
                          child: Slider(
                            value: canSeek ? displayedPositionMs : 0,
                            min: 0,
                            max: maxPosition,
                            activeColor: AppColors.purpleChipFg,
                            inactiveColor: AppColors.border,
                            onChanged: canSeek && !_isLoading
                                ? (value) {
                                    setState(() {
                                      _dragPositionMs = value;
                                    });
                                  }
                                : null,
                            onChangeEnd: canSeek
                                ? (value) {
                                    setState(() {
                                      _dragPositionMs = null;
                                    });

                                    unawaited(_seekTo(value, durationMs));
                                  }
                                : null,
                          ),
                        ),
                        SizedBox(
                          width: 40,
                          child: Text(
                            _formatDuration(duration),
                            textAlign: TextAlign.end,
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w600,
                              color: AppColors.slate500,
                            ),
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 2),

                    // Replay, playback speed and volume.
                    Row(
                      children: [
                        IconButton(
                          tooltip: 'Nghe lại từ đầu',
                          visualDensity: VisualDensity.compact,
                          onPressed: hasSource && !_isLoading
                              ? () => unawaited(_replayFromStart())
                              : null,
                          icon: const Icon(Icons.replay_rounded, size: 23),
                          color: AppColors.purpleChipFg,
                        ),

                        PopupMenuButton<double>(
                          tooltip: 'Tốc độ phát',
                          enabled: hasSource && !_isLoading,
                          onSelected: (speed) {
                            unawaited(_setPlaybackSpeed(speed));
                          },
                          itemBuilder: (context) {
                            return _availableSpeeds.map((speed) {
                              return PopupMenuItem<double>(
                                value: speed,
                                child: Row(
                                  children: [
                                    SizedBox(
                                      width: 48,
                                      child: Text(_speedLabel(speed)),
                                    ),
                                    if (_playbackSpeed == speed)
                                      const Icon(
                                        Icons.check,
                                        size: 18,
                                        color: AppColors.purpleChipFg,
                                      ),
                                  ],
                                ),
                              );
                            }).toList();
                          },
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 7,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.purpleChipBg,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: AppColors.purpleChipFg.withValues(
                                  alpha: 0.15,
                                ),
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  _speedLabel(_playbackSpeed),
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.purpleChipFg,
                                  ),
                                ),
                                const SizedBox(width: 2),
                                const Icon(
                                  Icons.arrow_drop_down,
                                  size: 18,
                                  color: AppColors.purpleChipFg,
                                ),
                              ],
                            ),
                          ),
                        ),

                        const Spacer(),

                        // Tap the volume icon to mute / unmute.
                        IconButton(
                          tooltip: _volume > 0 ? 'Tắt tiếng' : 'Bật tiếng',
                          visualDensity: VisualDensity.compact,
                          onPressed: hasSource ? _toggleMute : null,
                          icon: Icon(_volumeIcon(), size: 21),
                          color: AppColors.purpleChipFg,
                        ),

                        SizedBox(
                          width: 104,
                          child: Slider(
                            value: _volume,
                            min: 0,
                            max: 1,
                            divisions: 10,
                            activeColor: AppColors.purpleChipFg,
                            inactiveColor: AppColors.border,
                            onChanged: hasSource && !_isLoading
                                ? (value) {
                                    unawaited(_setVolume(value));
                                  }
                                : null,
                          ),
                        ),
                      ],
                    ),
                  ],
                );
              },
            );
          },
        );
      },
    );
  }
}
