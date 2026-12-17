import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../theme/app_colors.dart';
import '../../models/mock_test.dart';
import '../../models/test_attempt.dart';
import '../../providers/mock_test_select_provider.dart';
import '../../widgets/filter_tab.dart';
import '../test_history/test_history_screen.dart';
import 'select_test_parts_screen.dart';

class MockTestSelectScreen extends StatefulWidget {
  const MockTestSelectScreen({super.key});

  @override
  State<MockTestSelectScreen> createState() => _MockTestSelectScreenState();
}

class _MockTestSelectScreenState extends State<MockTestSelectScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<MockTestSelectProvider>().loadTests();
    });
  }

  @override
  Widget build(BuildContext context) => const _MockTestSelectView();
}

class _MockTestSelectView extends StatelessWidget {
  const _MockTestSelectView();

  void _openHistory(BuildContext context) {
    Navigator.of(
      context,
    ).push(MaterialPageRoute<void>(builder: (_) => const TestHistoryScreen()));
  }

  void _openSelection(
    BuildContext context,
    MockTest test,
    TestAttemptMode mode,
  ) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) =>
            SelectTestPartsScreen(testId: test.testId, initialMode: mode),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<MockTestSelectProvider>();

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: provider.loadTests,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(bottom: 24),
            children: [
              Container(
                width: double.infinity,
                margin: const EdgeInsets.all(16),
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: AppColors.brand,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: const Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Thi thử TOEIC',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 22,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    SizedBox(height: 8),
                    Text(
                      'Chọn đề để thi đầy đủ hoặc luyện tập theo từng Part.',
                      style: TextStyle(
                        color: Colors.white70,
                        fontSize: 13,
                        height: 1.4,
                      ),
                    ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                child: Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    onPressed: () => _openHistory(context),
                    icon: const Icon(Icons.history_rounded, size: 18),
                    label: const Text('Lịch sử làm bài'),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  children: [
                    Expanded(
                      child: FilterTab(
                        label: 'Tất cả',
                        active: provider.filter == TestFilter.all,
                        onTap: () => provider.changeFilter(TestFilter.all),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilterTab(
                        label: 'Đề đầy đủ',
                        active: provider.filter == TestFilter.fullTest,
                        onTap: () => provider.changeFilter(TestFilter.fullTest),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilterTab(
                        label: 'Luyện theo Part',
                        active: provider.filter == TestFilter.byPart,
                        onTap: () => provider.changeFilter(TestFilter.byPart),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Danh sách đề thi',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: AppColors.slate900,
                      ),
                    ),
                    Text(
                      '${provider.visibleTests.length} đề',
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.slate500,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              if (provider.status == TestSelectStatus.loading &&
                  provider.tests.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(36),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (provider.status == TestSelectStatus.error &&
                  provider.tests.isEmpty)
                _LoadError(
                  message: provider.errorMessage ?? 'Không thể tải đề thi.',
                  onRetry: provider.loadTests,
                )
              else if (provider.tests.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(32),
                  child: Center(child: Text('Chưa có đề thi khả dụng.')),
                )
              else if (provider.visibleTests.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(32),
                  child: Center(
                    child: Text(
                      provider.filter == TestFilter.fullTest
                          ? 'Chưa có đề thi đủ 200 câu.'
                          : 'Chưa có đề thi phù hợp.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.slate500,
                      ),
                    ),
                  ),
                )
              else
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Column(
                    children: provider.visibleTests
                        .map(
                          (test) => Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: _TestCard(
                              test: test,
                              filter: provider.filter,
                              onStartFull: () => _openSelection(
                                context,
                                test,
                                TestAttemptMode.full,
                              ),
                              onStartPart: () => _openSelection(
                                context,
                                test,
                                TestAttemptMode.part,
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TestCard extends StatelessWidget {
  const _TestCard({
    required this.test,
    required this.filter,
    required this.onStartFull,
    required this.onStartPart,
  });

  final MockTest test;
  final TestFilter filter;
  final VoidCallback onStartFull;
  final VoidCallback onStartPart;

  @override
  Widget build(BuildContext context) {
    // Full Test chỉ xuất hiện nếu đề đủ 200 câu.
    final showFullAction = test.supportsFullTest && filter != TestFilter.byPart;

    // Đề đã public luôn được phép hiển thị lựa chọn luyện Part.
    final showPartAction = filter != TestFilter.fullTest;

    final isPartOnly = test.isPartOnly;

    return Card(
      color: Colors.white,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 44,
                  height: 48,
                  decoration: BoxDecoration(
                    color: isPartOnly
                        ? AppColors.blueChipBg
                        : AppColors.blueChipBg,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(
                        Icons.assignment_outlined,
                        size: 19,
                        color: AppColors.brand,
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${test.totalQuestions}',
                        style: const TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: AppColors.brand,
                        ),
                      ),
                    ],
                  ),
                ),

                const SizedBox(width: 12),

                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        test.title,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                          color: AppColors.slate900,
                        ),
                      ),

                      const SizedBox(height: 5),

                      Text(
                        isPartOnly
                            ? 'Luyện theo Part · ${test.totalQuestions} câu'
                            : '${test.totalQuestions} câu · ${test.durationLabel}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.slate500,
                        ),
                      ),

                      if (isPartOnly) ...[
                        const SizedBox(height: 5),
                        const Text(
                          'Chỉ khả dụng ở chế độ luyện theo Part',
                          style: TextStyle(
                            fontSize: 11,
                            color: AppColors.brand,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),

                const Icon(Icons.chevron_right_rounded, color: AppColors.brand),
              ],
            ),

            if (showFullAction || showPartAction) ...[
              const SizedBox(height: 14),

              if (showFullAction && showPartAction)
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: onStartFull,
                        child: const Text('Thi đầy đủ'),
                      ),
                    ),

                    const SizedBox(width: 10),

                    Expanded(
                      child: ElevatedButton(
                        onPressed: onStartPart,
                        child: const Text('Luyện theo Part'),
                      ),
                    ),
                  ],
                )
              else if (showPartAction)
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: onStartPart,
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: const Text('Chọn Part để luyện tập'),
                  ),
                )
              else
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: onStartFull,
                    icon: const Icon(Icons.assignment_outlined),
                    label: const Text('Chọn đề thi đầy đủ'),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

class _LoadError extends StatelessWidget {
  const _LoadError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: onRetry, child: const Text('Thử lại')),
        ],
      ),
    );
  }
}
