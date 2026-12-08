# Candidate #79 · Tu Tiên sau Instant Reading RC1

Production tham chiếu là `14d54562d591e89b2a9d691dc7291587267023ec`. Rules candidate xuất phát từ toàn bộ ruleset Published `be044c09-8209-44eb-8c2b-7564c38bf318`. File `security/firestore-cultivation-candidate.rules` giữ điều kiện approvedPlayer và khóa các nhánh tiến trình mới. `firestore.rules` cũ trong repo khác bản Published.

## Bảng quyết định cho Owner

| Hạng mục | Đề xuất chờ duyệt |
|---|---|
| Tiến trình đọc | Bắt đầu từ mốc chuyển đổi đã xác nhận theo UID, không hồi tố. Giữ P2B ở mức 2 EXP và 2 Tu Vi mỗi phút hợp lệ, tối đa 180 phút/ngày UTC. Giữ EXP cũ. |
| 90 tầng | Chín cảnh giới, mười tầng mỗi cảnh giới. Dùng đường cong C2 với cơ số 20, 40, 70, 110, 160, 230, 330, 470, 650. Chi phí ở tầng t (1–10) là 2 × ceil(cơ số × (9+t)/20). Vượt đại cảnh giới bằng thao tác Đột Phá. |
| Đột Phá | Tỷ lệ tám cửa ải lần lượt 70/65/60/55/50/45/40/35%. Lần thứ tám thành công sau bảy thất bại tại cùng cửa. Trượt mất 15% chi phí cửa, làm tròn lên. Nội thương 5 phút, giảm 10% HP khi vào trận. |
| Pháp khí | Bốn ô đầu 20/30/40/50 Xu. Đề xuất mở dây chuyền tại Kim Đan tầng 1 và vòng tay tại Nguyên Anh tầng 1, giá 70/90 Xu. Hai ô sau khóa đến khi có ngưỡng trong marker do backend cấp. |
| Chỉ số | Dùng bảng C6 cho HP, ATK, DEF, SPD, QI. Hai/bốn món cùng hệ thưởng 5%/10% cho HP, ATK, DEF, tổng trần 15%. Lực Chiến chỉ dùng để hiển thị. |
| Công pháp | Đề xuất Liệt Phong Trảm từ Luyện Khí tầng 2, Thạch Giáp Quyết từ tầng 5 và Hàn Tuyền Chú từ Trúc Cơ tầng 1. Mỗi lần dùng tốn 6 Linh Lực, hồi 2 lượt. |
| Phần thưởng phó bản | Đề xuất lần thắng đầu mỗi ngày nhận 3 Xu và một vật phẩm COMMON từ bảng Owner chọn. Receipt theo ngày UTC giới hạn phần thưởng ở lần thắng đầu tiên. |
| Sổ Vinh Danh | Dùng chín tên danh hiệu trong C7 và huy hiệu Độ Kiếp Viên Mãn. Danh hiệu đầu từ Luyện Khí tầng 2; giữ huy hiệu ghim và danh hiệu đã trang bị. |

## Giao dịch và đường triển khai

- Backend nhận UID từ callable có Firebase Auth và App Check. Giao dịch đọc approval, enrollment và profile trước khi xử lý. Receipt trong nhánh riêng của profile chống lặp lệnh. Trận dùng combat-core hiện có; snapshot C6 cố định tại lúc vào. Một sự kiện thắng cập nhật kết quả, ví, Kho và receipt trong cùng transaction.
- G1 chỉ chuyển cửa sổ đã commit từ SQLite vào inbox theo UID và event ID. Trigger đọc snapshot do Eventarc cung cấp. P2B và C3 dùng chung tập slot. Cửa sổ chưa chứng minh được vị trí các slot hoạt động không đủ điều kiện cấp thưởng. Thời hạn retry trước lần ghi đầu chịu giới hạn 24 giờ của P2B.
- Trước phát hành, nối producer có quyền Worker vào G1 và relay có IAM tối thiểu. Producer phải kiểm chứng UID, quyền đọc, revision/segment, tiến trình hoạt động và chống cấp lặp cho cùng nội dung. PREFETCH, đọc lại từ cache và bookmark không được dùng làm chứng cứ. Hiện chưa có producer production đã nghiệm thu.
- Lấy lại Published Rules ngay trước triển khai, đối chiếu drift và sao lưu. Sau khi Owner phê duyệt RC, triển khai codebase Functions cultivation và candidate Rules từ `firebase.cultivation.json`, kiểm tra Functions/Rules đang hoạt động, rồi phát hành frontend. Giữ enrollment rỗng cho đến khi xác minh phiên bản frontend và tính tương thích của tất cả writer.
- Khi chuyển từng UID, cần transaction đồng thời đặt marker và enrollment, xác minh baseline P2B, epoch và bảo toàn số dư. Các writer cũ tác động đến EXP, cấp, Xu, Kho và Honor bị chặn cho UID đã chuyển. Phải chuyển hoặc kiểm tra tương thích Shop, quest, Arcade, loot, equip/pin Honor trước khi chuyển tài khoản thật. Helper nội bộ enrollCultivation chuyển theo UID sau khi control document xác nhận đủ điều kiện. Không có route công khai tự đăng ký.
- Rollback trước enrollment có thể khôi phục frontend Instant Reading và ruleset đã sao lưu. Sau enrollment, dừng issuer và lệnh mới, bảo toàn journal, snapshot và các document đã ghi; giữ Rules bảo vệ và backend đọc trong khi hoàn tác frontend. Chỉ khôi phục Rules cũ sau khi có migration ngược đã kiểm thử; mở lại quyền ghi cũ ngay sẽ làm mất bảo vệ tiến trình.

## Nghiệm thu còn lại

E2E trên thiết bị thật, đường xuất evidence của Worker, tự động hóa chuyển UID, tương thích writer cũ và hồi quy chọn/ghim danh hiệu cũ cùng C7 còn phải xác minh trước khi trình duyệt phát hành. Fixture trong Emulator chỉ dùng cho QA.
