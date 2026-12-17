import 'package:flutter/material.dart';

import '../../../../core/errors/app_exception.dart';

import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/personal_vocabulary_models.dart';
import '../../providers/personal_vocabulary_provider.dart';
import 'flashcard_session_screen.dart';
import 'flashcard_session_start_dialog.dart';

class PersonalVocabularyTopicScreen extends StatefulWidget {
  const PersonalVocabularyTopicScreen({super.key, required this.topic});
  final PersonalVocabularyTopic topic;
  @override
  State<PersonalVocabularyTopicScreen> createState() =>
      _PersonalVocabularyTopicScreenState();
}

class _PersonalVocabularyTopicScreenState
    extends State<PersonalVocabularyTopicScreen> {
  final _search = TextEditingController();
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted)
        context.read<PersonalVocabularyProvider>().loadWords(
          topicId: widget.topic.id,
        );
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _loadWords() =>
      context.read<PersonalVocabularyProvider>().loadWords(
        topicId: widget.topic.id,
        keyword: _search.text,
        forceRefresh: true,
      );

  Future<void> _editWord([PersonalVocabularyWord? word]) async {
    final draft = await showDialog<_PersonalVocabularyWordDraft>(
      context: context,
      builder: (_) => _PersonalVocabularyWordDialog(initialWord: word),
    );

    if (!mounted || draft == null) return;

    try {
      await context.read<PersonalVocabularyProvider>().saveWord(
        vocabularyId: word?.id,
        topicId: widget.topic.id,
        word: draft.word,
        definition: draft.definition,
        phonetic: draft.phonetic.trim().isEmpty ? null : draft.phonetic.trim(),
        example: draft.example.trim().isEmpty ? null : draft.example.trim(),
      );
    } catch (error) {
      if (mounted) {
        _showError(error);
      }
    }
  }

  Future<void> _deleteWord(PersonalVocabularyWord word) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Xóa từ vựng?'),
        content: Text('Bạn muốn xóa "${word.word}" khỏi bộ từ này?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    try {
      await context.read<PersonalVocabularyProvider>().deleteWord(word.id);
    } catch (error) {
      _showError(error);
    }
  }

  Future<void> _startFlashcards() async {
    final config = await showFlashcardSessionStartDialog(
      context: context,
      scope: 'PERSONAL',
    );
    if (!mounted || config == null) return;
    await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => FlashcardSessionScreen(
          topicId: widget.topic.id,
          topicName: widget.topic.name,
          mode: config.mode,
          limit: config.limit,
          scope: config.scope,
        ),
      ),
    );
    if (mounted) await _loadWords();
  }

  void _showError(Object error) {
    final message = error is AppException ? error.message : error.toString();
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<PersonalVocabularyProvider>();
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(
          widget.topic.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        backgroundColor: AppColors.bg,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        actions: [
          IconButton(
            tooltip: 'Ôn tập bằng Flashcard',
            onPressed: _startFlashcards,
            icon: const Icon(Icons.style_outlined),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: provider.isSaving ? null : () => _editWord(),
        icon: const Icon(Icons.add),
        label: const Text('Thêm từ'),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
              child: Column(
                children: [
                  TextField(
                    controller: _search,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _loadWords(),
                    decoration: InputDecoration(
                      hintText: 'Tìm từ hoặc nghĩa...',
                      prefixIcon: const Icon(Icons.search),
                      suffixIcon: IconButton(
                        onPressed: () {
                          _search.clear();
                          _loadWords();
                        },
                        icon: const Icon(Icons.close),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _startFlashcards,
                      icon: const Icon(Icons.style),
                      label: const Text('Học bộ từ này bằng Flashcard'),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(child: _buildList(provider)),
          ],
        ),
      ),
    );
  }

  Widget _buildList(PersonalVocabularyProvider provider) {
    if (provider.wordStatus == PersonalVocabularyStatus.loading &&
        provider.words.isEmpty)
      return const Center(child: CircularProgressIndicator());
    if (provider.wordStatus == PersonalVocabularyStatus.error &&
        provider.words.isEmpty)
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(provider.errorMessage ?? 'Không thể tải từ.'),
              const SizedBox(height: 10),
              OutlinedButton(
                onPressed: _loadWords,
                child: const Text('Thử lại'),
              ),
            ],
          ),
        ),
      );
    if (provider.words.isEmpty)
      return const Center(child: Text('Bộ từ này chưa có từ vựng.'));
    return RefreshIndicator(
      onRefresh: _loadWords,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 90),
        itemCount: provider.words.length,
        separatorBuilder: (_, _) => const SizedBox(height: 8),
        itemBuilder: (context, index) {
          final word = provider.words[index];
          return AppCard(
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                word.word,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if ((word.phonetic ?? '').isNotEmpty)
                    Text(
                      word.phonetic!,
                      style: const TextStyle(color: AppColors.slate500),
                    ),
                  const SizedBox(height: 4),
                  Text(
                    word.definition,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                  ),
                  if ((word.example ?? '').isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        word.example!,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontStyle: FontStyle.italic,
                          color: AppColors.slate500,
                        ),
                      ),
                    ),
                ],
              ),
              trailing: PopupMenuButton<String>(
                onSelected: (v) {
                  if (v == 'edit') _editWord(word);
                  if (v == 'delete') _deleteWord(word);
                },
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'edit', child: Text('Sửa')),
                  PopupMenuItem(value: 'delete', child: Text('Xóa')),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _PersonalVocabularyWordDraft {
  const _PersonalVocabularyWordDraft({
    required this.word,
    required this.phonetic,
    required this.definition,
    required this.example,
  });

  final String word;
  final String phonetic;
  final String definition;
  final String example;
}

class _PersonalVocabularyWordDialog extends StatefulWidget {
  const _PersonalVocabularyWordDialog({this.initialWord});

  final PersonalVocabularyWord? initialWord;

  @override
  State<_PersonalVocabularyWordDialog> createState() =>
      _PersonalVocabularyWordDialogState();
}

class _PersonalVocabularyWordDialogState
    extends State<_PersonalVocabularyWordDialog> {
  late final TextEditingController _wordController;
  late final TextEditingController _phoneticController;
  late final TextEditingController _definitionController;
  late final TextEditingController _exampleController;

  final GlobalKey<FormState> _formKey = GlobalKey<FormState>();

  @override
  void initState() {
    super.initState();

    final word = widget.initialWord;

    _wordController = TextEditingController(text: word?.word ?? '');

    _phoneticController = TextEditingController(text: word?.phonetic ?? '');

    _definitionController = TextEditingController(text: word?.definition ?? '');

    _exampleController = TextEditingController(text: word?.example ?? '');
  }

  @override
  void dispose() {
    _wordController.dispose();
    _phoneticController.dispose();
    _definitionController.dispose();
    _exampleController.dispose();

    super.dispose();
  }

  void _save() {
    if (!_formKey.currentState!.validate()) return;

    Navigator.of(context).pop(
      _PersonalVocabularyWordDraft(
        word: _wordController.text.trim(),
        phonetic: _phoneticController.text,
        definition: _definitionController.text.trim(),
        example: _exampleController.text,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isEditing = widget.initialWord != null;

    return AlertDialog(
      title: Text(isEditing ? 'Chỉnh sửa từ vựng' : 'Thêm từ vựng'),
      content: SizedBox(
        width: double.maxFinite,
        child: Form(
          key: _formKey,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextFormField(
                  controller: _wordController,
                  autofocus: true,
                  maxLength: 255,
                  textCapitalization: TextCapitalization.none,
                  decoration: const InputDecoration(labelText: 'Từ / cụm từ *'),
                  validator: (value) {
                    if (value == null || value.trim().isEmpty) {
                      return 'Nhập từ vựng.';
                    }
                    return null;
                  },
                ),

                TextFormField(
                  controller: _phoneticController,
                  maxLength: 255,
                  decoration: const InputDecoration(
                    labelText: 'Phiên âm (không bắt buộc)',
                  ),
                ),

                TextFormField(
                  controller: _definitionController,
                  maxLength: 10000,
                  minLines: 2,
                  maxLines: 4,
                  decoration: const InputDecoration(labelText: 'Nghĩa *'),
                  validator: (value) {
                    if (value == null || value.trim().isEmpty) {
                      return 'Nhập nghĩa của từ.';
                    }
                    return null;
                  },
                ),

                TextFormField(
                  controller: _exampleController,
                  maxLength: 10000,
                  minLines: 2,
                  maxLines: 4,
                  decoration: const InputDecoration(
                    labelText: 'Ví dụ (không bắt buộc)',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Hủy'),
        ),
        FilledButton(onPressed: _save, child: const Text('Lưu')),
      ],
    );
  }
}
