import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../theme/app_colors.dart';
import '../../auth/providers/auth_session_provider.dart';
import '../../auth/providers/change_password_provider.dart';
import '../../auth/widgets/field_label.dart';
import '../../auth/widgets/password_field.dart';
import '../../learning/providers/vocabulary_topic_provider.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _isLoadingNotifications = true;
  bool _isSavingNotifications = false;

  bool _isPasswordFormExpanded = false;

  String? _settingsUserId;
  String? _passwordEditingUserId;
  String? _passwordEditingSessionId;

  int _settingsLoadRevision = 0;
  bool _settingsReloadScheduled = false;

  final _passwordFormKey = GlobalKey<FormState>();
  final _currentPasswordController = TextEditingController();
  final _newPasswordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadNotifications());
  }

  @override
  void dispose() {
    _currentPasswordController.dispose();
    _newPasswordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  Future<void> _loadNotifications() async {
    if (!mounted) return;

    final revision = ++_settingsLoadRevision;
    final userId = context.read<AuthSessionProvider>().currentUser?.id;

    if (userId == null || userId.trim().isEmpty) {
      _settingsUserId = null;
      setState(() {
        _isLoadingNotifications = false;
        _isSavingNotifications = false;
      });
      return;
    }

    _settingsUserId = userId;
    setState(() => _isLoadingNotifications = true);

    final topicsProvider = context.read<VocabularyTopicsProvider>();

    await Future.wait([
      topicsProvider.refreshProgress(),
      topicsProvider.refreshLegacyProgressStatus(),
    ]);

    if (!mounted || revision != _settingsLoadRevision) return;

    if (context.read<AuthSessionProvider>().currentUser?.id != userId) {
      return;
    }

    setState(() => _isLoadingNotifications = false);
  }

  void _scheduleReloadForAccount(String? currentUserId) {
    if (currentUserId == _settingsUserId || _settingsReloadScheduled) return;

    _settingsReloadScheduled = true;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      _settingsReloadScheduled = false;

      if (!mounted) return;

      final activeUserId = context.read<AuthSessionProvider>().currentUser?.id;

      if (activeUserId != _settingsUserId) {
        _loadNotifications();
      }
    });
  }

  Future<void> _importLegacyProgress() async {
    final topicsProvider = context.read<VocabularyTopicsProvider>();

    if (topicsProvider.isImportingLegacyProgress ||
        !topicsProvider.hasUnassignedLegacyProgress) {
      return;
    }

    final userId = _settingsUserId;

    if (userId == null ||
        context.read<AuthSessionProvider>().currentUser?.id != userId) {
      return;
    }

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Nhập dữ liệu học cũ?'),
        content: const Text(
          'Dữ liệu này được lưu trước khi ứng dụng tách tiến trình theo tài khoản. '
          'Chỉ nhập khi bạn xác nhận dữ liệu đó thuộc về tài khoản đang đăng nhập. '
          'Dữ liệu hiện có của tài khoản sẽ không bị ghi đè.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Để sau'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Xác nhận nhập'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    if (context.read<AuthSessionProvider>().currentUser?.id != userId) {
      _showSettingsMessage(
        'Phiên tài khoản đã thay đổi. Vui lòng kiểm tra lại dữ liệu học cũ.',
      );
      return;
    }

    try {
      await topicsProvider.importLegacyProgress(confirmOwnership: true);

      if (!mounted ||
          context.read<AuthSessionProvider>().currentUser?.id != userId) {
        return;
      }

      await topicsProvider.refreshProgress();

      if (!mounted ||
          context.read<AuthSessionProvider>().currentUser?.id != userId) {
        return;
      }

      _showSettingsMessage('Đã nhập tiến trình học cũ cho tài khoản này.');
    } catch (error) {
      if (!mounted) return;

      _showSettingsMessage(
        error is StateError
            ? error.message.toString()
            : 'Không thể nhập dữ liệu học cũ. Vui lòng thử lại.',
      );
    }
  }

  void _showSettingsMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _updateNotifications(bool value) async {
    if (_isSavingNotifications || _isLoadingNotifications) return;

    final auth = context.read<AuthSessionProvider>();

    if (auth.currentUser?.id != _settingsUserId || _settingsUserId == null) {
      return;
    }

    setState(() => _isSavingNotifications = true);

    try {
      final topicsProvider = context.read<VocabularyTopicsProvider>();

      await topicsProvider.saveReviewSettings(
        dailyGoal: topicsProvider.dailyGoal,
        remindEnabled: value,
      );

      if (!mounted ||
          context.read<AuthSessionProvider>().currentUser?.id !=
              _settingsUserId) {
        return;
      }
    } catch (_) {
      if (mounted) {
        _showSettingsMessage('Không thể lưu cài đặt thông báo.');
      }
    } finally {
      if (mounted) {
        setState(() => _isSavingNotifications = false);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Change password
  // ---------------------------------------------------------------------------

  void _togglePasswordForm(bool canChangePassword) {
    if (!canChangePassword) {
      _showSettingsMessage('Tài khoản hiện tại chưa hỗ trợ đổi mật khẩu.');
      return;
    }

    final passwordProvider = context.read<ChangePasswordProvider>();

    if (passwordProvider.isLoading) return;

    if (_isPasswordFormExpanded) {
      _closePasswordForm();
      return;
    }

    final auth = context.read<AuthSessionProvider>();
    final user = auth.currentUser;
    final session = auth.currentSession;

    if (user == null || session == null || !auth.isAuthenticated) {
      _showSettingsMessage(
        'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
      );
      return;
    }

    passwordProvider.reset();

    setState(() {
      _isPasswordFormExpanded = true;
      _passwordEditingUserId = user.id;
      _passwordEditingSessionId = session.id;
    });
  }

  void _closePasswordForm() {
    final provider = context.read<ChangePasswordProvider>();

    if (provider.isLoading) return;

    _clearPasswordFields();
    provider.reset();

    setState(() {
      _isPasswordFormExpanded = false;
      _passwordEditingUserId = null;
      _passwordEditingSessionId = null;
    });
  }

  void _clearPasswordFields() {
    _currentPasswordController.clear();
    _newPasswordController.clear();
    _confirmPasswordController.clear();
    _passwordFormKey.currentState?.reset();
  }

  String? _validateCurrentPassword(String? value) {
    if (value == null || value.isEmpty) {
      return 'Vui lòng nhập mật khẩu hiện tại.';
    }

    return null;
  }

  String? _validateNewPassword(String? value) {
    final password = value ?? '';

    if (password.length < 8 ||
        !RegExp(r'[A-Z]').hasMatch(password) ||
        !RegExp(r'[a-z]').hasMatch(password) ||
        !RegExp(r'\d').hasMatch(password)) {
      return 'Cần tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số.';
    }

    if (password == _currentPasswordController.text) {
      return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    }

    return null;
  }

  String? _validateConfirmPassword(String? value) {
    if (value == null || value.isEmpty) {
      return 'Vui lòng xác nhận mật khẩu mới.';
    }

    if (value != _newPasswordController.text) {
      return 'Mật khẩu xác nhận không khớp.';
    }

    return null;
  }

  Future<void> _submitChangePassword() async {
    final form = _passwordFormKey.currentState;

    if (form == null || !form.validate()) return;

    final auth = context.read<AuthSessionProvider>();
    final user = auth.currentUser;
    final session = auth.currentSession;

    // Verify that the account/session is still the one that opened this form.
    if (user == null ||
        !auth.isAuthenticated ||
        user.id != _passwordEditingUserId ||
        session == null ||
        session.id != _passwordEditingSessionId) {
      _showSettingsMessage(
        'Phiên đăng nhập đã thay đổi. Vui lòng mở lại phần đổi mật khẩu.',
      );

      _closePasswordForm();
      return;
    }

    final provider = context.read<ChangePasswordProvider>();

    if (provider.isLoading) return;

    final success = await provider.changePassword(
      userId: user.id,
      currentPassword: _currentPasswordController.text,
      newPassword: _newPasswordController.text,
      confirmPassword: _confirmPasswordController.text,
    );

    if (!mounted) return;

    if (!success) {
      final message = provider.errorMessage;

      if (message != null && message.isNotEmpty) {
        _showSettingsMessage(message);
      }

      return;
    }

    // API Auth invalidates AuthSessionProvider after Backend revokes sessions.
    // Test Data may keep the local session, so check the active user again.
    final activeUser = context.read<AuthSessionProvider>().currentUser;

    final sessionWasInvalidated = activeUser?.id != user.id;

    _clearPasswordFields();
    provider.reset();

    setState(() {
      _isPasswordFormExpanded = false;
      _passwordEditingUserId = null;
      _passwordEditingSessionId = null;
    });

    if (sessionWasInvalidated) {
      _showSettingsMessage(
        'Đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.',
      );
    } else {
      _showSettingsMessage('Đổi mật khẩu thành công.');
    }
  }

  Widget _buildPasswordSection({
    required bool canChangePassword,
    required bool isChangingPassword,
  }) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(14),
      child: Column(
        children: [
          ListTile(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
            leading: const Icon(Icons.lock_outline, color: AppColors.brand),
            title: const Text('Đổi mật khẩu'),
            subtitle: Text(
              !canChangePassword
                  ? 'Chưa được hỗ trợ với tài khoản hiện tại'
                  : _isPasswordFormExpanded
                  ? 'Nhập mật khẩu hiện tại và mật khẩu mới'
                  : 'Thay đổi mật khẩu tài khoản',
            ),
            trailing: Icon(
              _isPasswordFormExpanded ? Icons.expand_less : Icons.expand_more,
              color: AppColors.slate400,
            ),
            onTap: isChangingPassword
                ? null
                : () => _togglePasswordForm(canChangePassword),
          ),

          if (_isPasswordFormExpanded && canChangePassword) ...[
            const Divider(height: 1, color: AppColors.border),

            Padding(
              padding: const EdgeInsets.all(16),
              child: Form(
                key: _passwordFormKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Bảo vệ tài khoản',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: AppColors.slate900,
                      ),
                    ),

                    const SizedBox(height: 6),

                    const Text(
                      'Nhập mật khẩu hiện tại để xác nhận quyền truy cập. '
                      'Sau khi đổi mật khẩu, Backend sẽ thu hồi các phiên '
                      'đăng nhập hiện có.',
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.4,
                        color: AppColors.slate500,
                      ),
                    ),

                    const SizedBox(height: 18),

                    const FieldLabel('Mật khẩu hiện tại'),
                    const SizedBox(height: 6),

                    PasswordField(
                      controller: _currentPasswordController,
                      autofillHints: const [AutofillHints.password],
                      validator: _validateCurrentPassword,
                      enabled: !isChangingPassword,
                    ),

                    const SizedBox(height: 16),

                    const FieldLabel('Mật khẩu mới'),
                    const SizedBox(height: 6),

                    PasswordField(
                      controller: _newPasswordController,
                      autofillHints: const [AutofillHints.newPassword],
                      validator: _validateNewPassword,
                      enabled: !isChangingPassword,
                    ),

                    const SizedBox(height: 5),

                    const Text(
                      'Tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số.',
                      style: TextStyle(fontSize: 12, color: AppColors.slate400),
                    ),

                    const SizedBox(height: 16),

                    const FieldLabel('Xác nhận mật khẩu mới'),
                    const SizedBox(height: 6),

                    PasswordField(
                      controller: _confirmPasswordController,
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _submitChangePassword(),
                      autofillHints: const [AutofillHints.newPassword],
                      validator: _validateConfirmPassword,
                      enabled: !isChangingPassword,
                    ),

                    const SizedBox(height: 22),

                    SizedBox(
                      width: double.infinity,
                      height: 46,
                      child: FilledButton(
                        onPressed: isChangingPassword
                            ? null
                            : _submitChangePassword,
                        child: isChangingPassword
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Text('Cập nhật mật khẩu'),
                      ),
                    ),

                    const SizedBox(height: 8),

                    SizedBox(
                      width: double.infinity,
                      child: TextButton(
                        onPressed: isChangingPassword
                            ? null
                            : _closePasswordForm,
                        child: const Text('Hủy'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // Screen
  // ---------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final sessionProvider = context.watch<AuthSessionProvider>();
    final session = sessionProvider.currentSession;
    final currentUser = sessionProvider.currentUser;

    final topicsProvider = context.watch<VocabularyTopicsProvider>();

    final changePasswordProvider = context.watch<ChangePasswordProvider>();

    final canChangePassword = sessionProvider.canChangePassword;
    final isChangingPassword = changePasswordProvider.isLoading;

    _scheduleReloadForAccount(currentUser?.id);

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: const Text('Cài đặt'),
        backgroundColor: AppColors.bg,
        surfaceTintColor: Colors.transparent,
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (topicsProvider.hasUnassignedLegacyProgress)
            Container(
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.blueChipBg,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Có dữ liệu học từ phiên bản cũ',
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      color: AppColors.slate900,
                    ),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Dữ liệu chưa được gắn với tài khoản nào. Bạn có thể nhập sau khi xác nhận quyền sở hữu. '
                    'Dữ liệu hiện có của tài khoản sẽ không bị ghi đè.',
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.slate700,
                      height: 1.4,
                    ),
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton(
                    onPressed: topicsProvider.isImportingLegacyProgress
                        ? null
                        : _importLegacyProgress,
                    child: topicsProvider.isImportingLegacyProgress
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('Kiểm tra và nhập dữ liệu'),
                  ),
                ],
              ),
            ),

          // Reminder notification
          SwitchListTile.adaptive(
            value: topicsProvider.remindEnabled,
            onChanged: _isLoadingNotifications || _isSavingNotifications
                ? null
                : _updateNotifications,
            title: const Text('Thông báo nhắc học'),
            subtitle: const Text(
              'Lưu tùy chọn theo tài khoản; thông báo thiết bị chưa được lập lịch.',
            ),
            activeThumbColor: Colors.white,
            activeTrackColor: AppColors.brand,
            inactiveThumbColor: Colors.white,
            inactiveTrackColor: AppColors.slate200,
            contentPadding: const EdgeInsets.symmetric(horizontal: 12),
            tileColor: Colors.white,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
          ),

          const SizedBox(height: 20),

          const Padding(
            padding: EdgeInsets.only(left: 4, bottom: 8),
            child: Text(
              'Bảo mật tài khoản',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: AppColors.slate500,
              ),
            ),
          ),

          // Change password is handled directly in SettingsScreen.
          _buildPasswordSection(
            canChangePassword: canChangePassword,
            isChangingPassword: isChangingPassword,
          ),

          const SizedBox(height: 12),

          // Current session
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.devices_outlined, color: AppColors.brand),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Text(
                        'Phiên đăng nhập hiện tại',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: AppColors.slate900,
                        ),
                      ),
                    ),
                    Icon(
                      Icons.circle,
                      color: session == null
                          ? AppColors.slate400
                          : AppColors.success,
                      size: 9,
                    ),
                    const SizedBox(width: 5),
                    Text(
                      session == null ? 'Không hoạt động' : 'Đang hoạt động',
                      style: TextStyle(
                        color: session == null
                            ? AppColors.slate500
                            : AppColors.success,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),

                const SizedBox(height: 14),

                _SessionDetailRow(
                  label: 'Tài khoản',
                  value: currentUser?.email ?? '—',
                ),

                const SizedBox(height: 8),

                _SessionDetailRow(
                  label: 'Thiết bị',
                  value: session?.deviceLabel ?? 'Chưa có phiên hoạt động',
                ),

                const SizedBox(height: 8),

                _SessionDetailRow(
                  label: 'Đăng nhập lúc',
                  value: session == null
                      ? '—'
                      : _formatDateTime(session.startedAt),
                ),

                const SizedBox(height: 12),

                const Text(
                  'Token đăng nhập được lưu trong vùng lưu trữ bảo mật của thiết bị. '
                  'Mã phiên hiển thị tại đây là metadata cục bộ, không phải session ID của Backend.',
                  style: TextStyle(
                    fontSize: 12,
                    color: AppColors.slate500,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 12),

          const ListTile(
            tileColor: Colors.white,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.all(Radius.circular(14)),
            ),
            leading: Icon(Icons.info_outline, color: AppColors.brand),
            title: Text('Phiên bản ứng dụng'),
            trailing: Text(
              '1.0.0',
              style: TextStyle(color: AppColors.slate500),
            ),
          ),
        ],
      ),
    );
  }
}

class _SessionDetailRow extends StatelessWidget {
  const _SessionDetailRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 112,
          child: Text(
            label,
            style: const TextStyle(color: AppColors.slate500, fontSize: 13),
          ),
        ),
        Expanded(
          child: Text(
            value,
            style: const TextStyle(
              color: AppColors.slate900,
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    );
  }
}

String _formatDateTime(DateTime value) {
  final date = value.toLocal();
  final day = date.day.toString().padLeft(2, '0');
  final month = date.month.toString().padLeft(2, '0');
  final hour = date.hour.toString().padLeft(2, '0');
  final minute = date.minute.toString().padLeft(2, '0');

  return '$day/$month/${date.year} $hour:$minute';
}
