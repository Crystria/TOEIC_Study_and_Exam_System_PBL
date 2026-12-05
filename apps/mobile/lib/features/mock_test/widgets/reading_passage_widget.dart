import 'package:flutter/material.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:markdown/markdown.dart' as md;

import '../../../theme/app_colors.dart';

class ReadingPassageWidget extends StatefulWidget {
  const ReadingPassageWidget({
    super.key,
    required this.data,
    this.highlightedSnippets = const [],
    this.highlightEnabled = false,
    this.showHighlightControl = false,
    this.onHighlightEnabledChanged,
    this.onAddHighlight,
    this.onRemoveHighlight,
  });

  final String data;

  /// Text snippets already highlighted for this Question Group.
  final List<String> highlightedSnippets;

  /// Controls whether the user can add/remove highlights.
  final bool highlightEnabled;

  /// Only enabled on the active Exam screen.
  final bool showHighlightControl;

  final ValueChanged<bool>? onHighlightEnabledChanged;
  final ValueChanged<String>? onAddHighlight;
  final ValueChanged<String>? onRemoveHighlight;

  /// Converts Part 6 placeholders into readable blanks before Markdown parsing.
  static String formatPart6Passage(String value) {
    return value.replaceAllMapped(
      RegExp(r'\[\[(\d+)\]\]'),
      (match) => '(${match.group(1)}) __________',
    );
  }

  @override
  State<ReadingPassageWidget> createState() => _ReadingPassageWidgetState();
}

class _ReadingPassageWidgetState extends State<ReadingPassageWidget> {
  String? _pendingSelection;

  String get _renderData {
    var result = widget.data;

    // Longer snippets are processed first to avoid overlapping replacements.
    final snippets =
        widget.highlightedSnippets
            .map((value) => value.trim())
            .where((value) => value.isNotEmpty)
            .toSet()
            .toList()
          ..sort((a, b) => b.length.compareTo(a.length));

    for (final snippet in snippets) {
      final index = result.indexOf(snippet);

      if (index < 0) continue;

      result = result.replaceRange(
        index,
        index + snippet.length,
        '\uE000$snippet\uE001',
      );
    }

    return result;
  }

  void _handleSelectionChanged(
    String? text,
    TextSelection selection,
    SelectionChangedCause? cause,
  ) {
    final selected = text == null || !selection.isValid || selection.isCollapsed
        ? ''
        : selection.textInside(text).trim();

    if (selected == _pendingSelection) return;

    setState(() {
      _pendingSelection = selected.isEmpty ? null : selected;
    });
  }

  Widget _buildSelectionToolbar(
    BuildContext context,
    EditableTextState editableTextState,
  ) {
    final selected = _pendingSelection?.trim() ?? '';
    final buttonItems = <ContextMenuButtonItem>[
      ...editableTextState.contextMenuButtonItems,
    ];

    final canHighlight =
        widget.highlightEnabled &&
        selected.isNotEmpty &&
        (widget.onAddHighlight != null || widget.onRemoveHighlight != null);

    if (canHighlight) {
      final alreadyHighlighted = widget.highlightedSnippets.contains(selected);

      buttonItems.add(
        ContextMenuButtonItem(
          label: alreadyHighlighted ? 'Bỏ tô sáng' : 'Tô sáng',
          onPressed: () {
            editableTextState.hideToolbar();

            if (alreadyHighlighted) {
              widget.onRemoveHighlight?.call(selected);
            } else {
              widget.onAddHighlight?.call(selected);
            }

            setState(() {
              _pendingSelection = null;
            });
          },
        ),
      );
    }

    return AdaptiveTextSelectionToolbar.buttonItems(
      anchors: editableTextState.contextMenuAnchors,
      buttonItems: buttonItems,
    );
  }

  MarkdownStyleSheet _buildStyleSheet(BuildContext context) {
    final base = MarkdownStyleSheet.fromTheme(Theme.of(context));

    return base.copyWith(
      p: const TextStyle(fontSize: 14, height: 1.6, color: AppColors.slate900),
      h1: const TextStyle(
        fontSize: 20,
        height: 1.35,
        fontWeight: FontWeight.w800,
        color: AppColors.slate900,
      ),
      h2: const TextStyle(
        fontSize: 18,
        height: 1.4,
        fontWeight: FontWeight.w800,
        color: AppColors.slate900,
      ),
      h3: const TextStyle(
        fontSize: 16,
        height: 1.4,
        fontWeight: FontWeight.w700,
        color: AppColors.slate900,
      ),
      strong: const TextStyle(
        fontWeight: FontWeight.w800,
        color: AppColors.slate900,
      ),
      tableHead: const TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.w800,
        color: AppColors.slate900,
      ),
      tableBody: const TextStyle(
        fontSize: 13,
        height: 1.45,
        color: AppColors.slate900,
      ),
      tableBorder: TableBorder.all(color: AppColors.border, width: 0.8),
      tableHeadCellsDecoration: const BoxDecoration(
        color: AppColors.blueChipBg,
      ),
      tableCellsPadding: const EdgeInsets.symmetric(
        horizontal: 10,
        vertical: 9,
      ),
      tableHeadCellsPadding: const EdgeInsets.symmetric(
        horizontal: 10,
        vertical: 9,
      ),
      tableScrollbarThumbVisibility: true,
      blockSpacing: 10,
      listIndent: 24,
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.data.trim().isEmpty) {
      return const Text(
        'Không có nội dung tài liệu.',
        style: TextStyle(fontSize: 13, color: AppColors.slate500),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (widget.showHighlightControl) ...[
          Row(
            children: [
              const Icon(
                Icons.highlight_alt_outlined,
                size: 19,
                color: AppColors.slate700,
              ),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'Highlight nội dung',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: AppColors.slate700,
                  ),
                ),
              ),
              Switch.adaptive(
                value: widget.highlightEnabled,
                onChanged: widget.onHighlightEnabledChanged,
                activeTrackColor: AppColors.brand,
              ),
            ],
          ),
          const SizedBox(height: 8),
        ],
        MarkdownBody(
          data: _renderData,
          selectable: true,
          shrinkWrap: true,
          fitContent: true,
          softLineBreak: true,
          styleSheet: _buildStyleSheet(context),
          extensionSet: md.ExtensionSet(
            md.ExtensionSet.gitHubFlavored.blockSyntaxes,
            <md.InlineSyntax>[
              ...md.ExtensionSet.gitHubFlavored.inlineSyntaxes,
              _ExamHighlightSyntax(),
            ],
          ),
          builders: {'exam-highlight': _ExamHighlightElementBuilder()},
          onSelectionChanged: _handleSelectionChanged,
          contextMenuBuilder: _buildSelectionToolbar,
        ),
      ],
    );
  }
}

/// Internal Markdown syntax used to render stored Highlight snippets.
class _ExamHighlightSyntax extends md.InlineSyntax {
  _ExamHighlightSyntax() : super(r'\uE000([\s\S]+?)\uE001');

  @override
  bool onMatch(md.InlineParser parser, Match match) {
    parser.addNode(md.Element.text('exam-highlight', match[1]!));

    return true;
  }
}

class _ExamHighlightElementBuilder extends MarkdownElementBuilder {
  _ExamHighlightElementBuilder();

  @override
  Widget? visitElementAfter(md.Element element, TextStyle? preferredStyle) {
    final baseStyle = preferredStyle ?? const TextStyle();

    return Text.rich(
      TextSpan(
        text: element.textContent,
        style: baseStyle.copyWith(backgroundColor: const Color(0xFFFFE58A)),
      ),
    );
  }
}
