import 'package:flutter/material.dart';

import '../../../core/utils/media_url_resolver.dart';
import '../../../theme/app_colors.dart';

/// Shared image widget for Question images and Question Group assets.
///
/// Uses MediaUrlResolver so Android Emulator can access media exposed
/// by the host machine through localhost / 127.0.0.1.
class ExamImageWidget extends StatefulWidget {
  const ExamImageWidget({
    super.key,
    required this.sourceUrl,
    this.width = double.infinity,
    this.height,
    this.fit = BoxFit.contain,
    this.semanticLabel = 'Hình ảnh câu hỏi',
    this.errorMessage = 'Không thể tải hình ảnh.',
    this.borderRadius = BorderRadius.zero,
  });

  final String? sourceUrl;
  final double? width;
  final double? height;
  final BoxFit fit;
  final String semanticLabel;
  final String errorMessage;
  final BorderRadius borderRadius;

  @override
  State<ExamImageWidget> createState() => _ExamImageWidgetState();
}

class _ExamImageWidgetState extends State<ExamImageWidget> {
  int _retryVersion = 0;

  @override
  void didUpdateWidget(covariant ExamImageWidget oldWidget) {
    super.didUpdateWidget(oldWidget);

    if (oldWidget.sourceUrl != widget.sourceUrl) {
      _retryVersion = 0;
    }
  }

  String? _resolveSourceUrl() {
    final rawUrl = widget.sourceUrl?.trim();

    if (rawUrl == null || rawUrl.isEmpty) {
      return null;
    }

    try {
      return MediaUrlResolver.resolve(rawUrl);
    } on FormatException {
      return null;
    }
  }

  void _retry() {
    if (!mounted) return;

    setState(() {
      _retryVersion++;
    });
  }

  Widget _buildFailure({required bool allowRetry}) {
    return Container(
      width: widget.width,
      height: widget.height ?? 160,
      padding: const EdgeInsets.all(16),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [AppColors.slate50, AppColors.blueChipBg],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      child: Semantics(
        label: widget.semanticLabel,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.image_not_supported_outlined,
              size: 40,
              color: AppColors.slate400,
            ),
            const SizedBox(height: 8),
            Text(
              widget.errorMessage,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 12,
                height: 1.4,
                color: AppColors.slate700,
              ),
            ),
            if (allowRetry) ...[
              const SizedBox(height: 6),
              TextButton.icon(
                onPressed: _retry,
                icon: const Icon(Icons.refresh, size: 16),
                label: const Text('Thử tải lại'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final resolvedUrl = _resolveSourceUrl();

    final Widget image;

    if (resolvedUrl == null) {
      image = _buildFailure(allowRetry: false);
    } else {
      image = Image.network(
        resolvedUrl,
        key: ValueKey('$resolvedUrl-$_retryVersion'),
        width: widget.width,
        height: widget.height,
        fit: widget.fit,
        semanticLabel: widget.semanticLabel,
        gaplessPlayback: true,
        loadingBuilder: (context, child, loadingProgress) {
          if (loadingProgress == null) {
            return child;
          }

          final expectedBytes = loadingProgress.expectedTotalBytes;

          final progress = expectedBytes == null || expectedBytes <= 0
              ? null
              : loadingProgress.cumulativeBytesLoaded / expectedBytes;

          return SizedBox(
            width: widget.width,
            height: widget.height ?? 160,
            child: Center(
              child: CircularProgressIndicator(
                value: progress,
                strokeWidth: 2.5,
                color: AppColors.brand,
              ),
            ),
          );
        },
        errorBuilder: (context, error, stackTrace) {
          return _buildFailure(allowRetry: true);
        },
      );
    }

    return ClipRRect(borderRadius: widget.borderRadius, child: image);
  }
}
