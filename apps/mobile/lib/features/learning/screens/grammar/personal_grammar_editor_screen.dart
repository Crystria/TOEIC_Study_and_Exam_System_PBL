import 'package:flutter/material.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/grammar_lesson.dart';
import '../../providers/personal_grammar_provider.dart';

class PersonalGrammarEditorScreen extends StatefulWidget {
  const PersonalGrammarEditorScreen({super.key, this.lesson});

  final GrammarLesson? lesson;

  @override
  State<PersonalGrammarEditorScreen> createState() =>
      _PersonalGrammarEditorScreenState();
}

class _PersonalGrammarEditorScreenState
    extends State<PersonalGrammarEditorScreen> {
  final _formKey = GlobalKey<FormState>();

  late final TextEditingController _titleController;
  late final TextEditingController _categoryController;
  late final TextEditingController _contentController;

  bool _showPreview = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();

    _titleController = TextEditingController(text: widget.lesson?.title ?? '');

    _categoryController = TextEditingController(
      text: widget.lesson?.category ?? '',
    );

    _contentController = TextEditingController(
      text: widget.lesson?.contentMarkdown ?? '',
    );
  }

  @override
  void dispose() {
    _titleController.dispose();
    _categoryController.dispose();
    _contentController.dispose();

    super.dispose();
  }

  // ============================================================
  // VALIDATION
  // ============================================================

  String? _requiredValidator(String? value, String fieldName) {
    if (value == null || value.trim().isEmpty) {
      return 'Vui lòng nhập $fieldName.';
    }

    return null;
  }

  // ============================================================
  // SAVE
  // ============================================================

  Future<void> _save() async {
    if (_saving) return;

    if (!_formKey.currentState!.validate()) return;

    final title = _titleController.text.trim();
    final category = _categoryController.text.trim();
    final content = _contentController.text.trim();

    if (content.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng nhập nội dung bài học.')),
      );
      return;
    }

    if (content.length > 100000) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Nội dung vượt quá 100000 ký tự.')),
      );
      return;
    }

    setState(() {
      _saving = true;
    });

    try {
      await context.read<PersonalGrammarProvider>().saveLesson(
        lessonId: widget.lesson?.id,
        lessonTitle: title,
        category: category,
        contentMarkdown: content,
      );

      if (!mounted) return;

      Navigator.of(context).pop(true);
    } catch (_) {
      if (!mounted) return;

      final message =
          context.read<PersonalGrammarProvider>().errorMessage ??
          'Không thể lưu bài ngữ pháp. Vui lòng thử lại.';

      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
    } finally {
      if (mounted) {
        setState(() {
          _saving = false;
        });
      }
    }
  }

  // ============================================================
  // UI
  // ============================================================

  @override
  Widget build(BuildContext context) {
    final isEditing = widget.lesson != null;

    return Scaffold(
      backgroundColor: AppColors.bg,

      appBar: AppBar(
        backgroundColor: AppColors.bg,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        title: Text(
          isEditing ? 'Sửa bài ngữ pháp' : 'Thêm bài ngữ pháp',
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
        ),
      ),

      body: SafeArea(
        child: Form(
          key: _formKey,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 18),
            children: [
              // TITLE
              const Text(
                'Tiêu đề bài học *',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: AppColors.slate700,
                ),
              ),

              const SizedBox(height: 6),

              TextFormField(
                controller: _titleController,
                maxLength: 255,
                textCapitalization: TextCapitalization.sentences,
                validator: (value) => _requiredValidator(value, 'tiêu đề'),
                decoration: const InputDecoration(
                  hintText: 'Ví dụ: Cách sử dụng thì quá khứ đơn',
                  counterText: '',
                ),
              ),

              const SizedBox(height: 14),

              // CATEGORY
              const Text(
                'Danh mục *',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: AppColors.slate700,
                ),
              ),

              const SizedBox(height: 6),

              TextFormField(
                controller: _categoryController,
                maxLength: 255,
                textCapitalization: TextCapitalization.sentences,
                validator: (value) => _requiredValidator(value, 'danh mục'),
                decoration: const InputDecoration(
                  hintText: 'Ví dụ: Thì động từ, Câu điều kiện...',
                  counterText: '',
                ),
              ),

              const SizedBox(height: 14),

              // MARKDOWN CONTENT
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Nội dung (Markdown) *',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: AppColors.slate700,
                    ),
                  ),

                  Text(
                    '${_contentController.text.length}/100000',
                    style: const TextStyle(
                      fontSize: 11,
                      color: AppColors.slate500,
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 6),

              if (!_showPreview)
                TextFormField(
                  controller: _contentController,
                  minLines: 10,
                  maxLines: 16,
                  maxLength: 100000,
                  textCapitalization: TextCapitalization.sentences,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    alignLabelWithHint: true,
                    hintText:
                        '# Tiêu đề\n\n'
                        'Giải thích cấu trúc ngữ pháp...\n\n'
                        '- Cách dùng 1\n'
                        '- Cách dùng 2\n\n'
                        '**Ví dụ:**\n\n'
                        'The meeting started yesterday.',
                    filled: true,
                    fillColor: Colors.white,
                    counterText: '',
                  ),
                )
              else
                AppCard(
                  child: _contentController.text.trim().isEmpty
                      ? const Text(
                          'Chưa có nội dung để xem trước.',
                          style: TextStyle(color: AppColors.slate500),
                        )
                      : MarkdownBody(
                          data: _contentController.text,
                          selectable: true,
                        ),
                ),

              const SizedBox(height: 8),

              // PREVIEW BUTTON
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  onPressed: _saving
                      ? null
                      : () {
                          setState(() {
                            _showPreview = !_showPreview;
                          });
                        },
                  icon: Icon(
                    _showPreview
                        ? Icons.edit_note_rounded
                        : Icons.visibility_outlined,
                  ),
                  label: Text(
                    _showPreview ? 'Quay lại chỉnh sửa' : 'Xem trước nội dung',
                  ),
                ),
              ),

              const SizedBox(height: 8),

              const Text(
                'Hỗ trợ Markdown: tiêu đề (#), danh sách (-), '
                'chữ đậm (**...**), chữ nghiêng (*...*) và khối mã.',
                style: TextStyle(
                  fontSize: 11,
                  color: AppColors.slate500,
                  height: 1.4,
                ),
              ),
            ],
          ),
        ),
      ),

      // FIXED BOTTOM ACTIONS
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: _saving ? null : () => Navigator.of(context).pop(),
                child: const Text('Hủy'),
              ),
            ),

            const SizedBox(width: 10),

            Expanded(
              child: ElevatedButton.icon(
                onPressed: _saving ? null : _save,
                icon: _saving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.save_outlined),
                label: Text(_saving ? 'Đang lưu...' : 'Lưu bài học'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
