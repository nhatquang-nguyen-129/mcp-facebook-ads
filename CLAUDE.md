# mcp-facebook-ads — quy tắc cho Claude

MCP server nội bộ trên Google Cloud Run để Claude vận hành Meta Ads qua custom connector. **An toàn hơn tiện lợi.** Khi nghi ngờ: dừng và hỏi.

**Đang chuyển đổi (từ 2026-12-22, `branch_2x`, version 2.0.0)** theo `docs/02-kien-truc.md`: bỏ phần chạy local (CLI cho terminal,
`.env`, hook `.halt`, skill và subagent Claude Code), giữ lõi (guard, tiền VND, client Meta, plan/apply, test) làm lõi cho MCP server.
Claude gọi tool của server; server không gọi Claude API. Đến khi xong, các mục Quy trình và Lệnh bên dưới vẫn mô tả lõi v1.

## Phạm vi

- ĐƯỢC: đọc báo cáo; tạo campaign / adset / ad / adcreative; bật/tắt; đổi ngân sách, bid, targeting, end_time.
- CẤM TUYỆT ĐỐI: cài đặt tài khoản quảng cáo, thanh toán, funding source, spend_cap của tài khoản,
  người dùng/phân quyền, Business Manager, đăng bài Page, nhắn tin. Không đề xuất cách làm vòng các việc này.
- Tiền tệ **VND, không có số lẻ**: 1 đơn vị API = 1 VNĐ. Không bao giờ nhân/chia 100. Viết tiền có dấu chấm ngàn: 1.500.000 ₫.
- Múi giờ Asia/Saigon. "Hôm nay", "hôm qua" tính theo giờ Việt Nam.
- Đối tượng mới luôn PAUSED và tên bắt đầu bằng `META_NAME_PREFIX` (mặc định `[AI]`).

## Quy tắc setup KidsPlaza

Trước khi lập plan tạo, đổi tên, nhân bản camp hoặc đổi ngân sách: đọc `rules/kidsplaza/README.md` và các file liên quan
(`naming-convention.md`, `campaign.md`, `adset.md`, `ad.md`, `taxonomy-san-pham.md`). Quy trình thêm bài mới nằm ở `adset.md`. Chi tiết nằm ở đó, dưới đây chỉ là tóm tắt.

- **Giai đoạn 1 (đang áp dụng):** chỉ thay đổi campaign có `track = Category`: bật/tắt, đổi tên campaign, đổi ngân sách ngày
  của ad set. **Chưa tạo mới, chưa nhân bản.** Phạm vi này hẹp hơn mục Phạm vi ở trên và được ưu tiên.
- Các giai đoạn sau: agent chỉ tạo camp `Reach` / `Engage` từ bài viết có sẵn. `Lead`, `Traffic`, `Sales`, `App` luôn tạo thủ công.
- **Tên campaign:** `objective|budget_group|region|category_level_1|year|month|optimization|track|pillar|group`,
  không gắn tag AI (ad set cũng vậy). `year`, `month` là tháng camp chạy; tháng viết `Jan` … `Dec`.
- **Tag AI chỉ ở tên ad:** ad và creative do agent tạo có tên bắt đầu bằng `[AI] `, phần sau tự do (agent gợi ý theo hook
  bài viết, người dùng chốt), trùng tên không sao. Bài viết phải thuộc Page `META_PAGE_ID` (ad.md A8).
- Camp `Category` chỉ chạy cho đúng một tháng, sang tháng mới là campaign mới.
- **Ngân sách:** luôn là ngân sách ngày ở ad set, không dùng lifetime. Cấu trúc 1-N-N, mỗi ad set đúng 1 ad.
  Ngân sách tổng = `initial_budget` + `adjusted_budget` (âm hoặc dương) + `additional_budget`; không đặt số tổng vào ngân sách ngày.

## Việc đang tiến hành (cập nhật 2026-12-22)

Đọc mục này trước khi làm tiếp. Xong việc nào thì xoá dòng đó và ghi quy tắc vào file tương ứng trong `rules/kidsplaza/`.

**Đã chốt** (chi tiết trong `rules/kidsplaza/`):
- Campaign `Category`: tên, tham số gửi Meta, campaign spending limit, chọn `Reach` / `Engage`.
- Ad set `Category`: vị trí, đối tượng, placement, giá thầu (`billing_event` IMPRESSIONS, `destination_type` ON_POST cho Engage·PPE),
  tần suất, giờ chạy (bài khuyến mại đến cuối tuần: từ lúc set đến 23:59 Chủ nhật), barem và cách hạ ngân sách (S18–S20).
- Tên ad set: `location` (mã 3 ký tự, `NAT` / `NOR` / `SOU`), `angle` = `Catalog` / `Announcement` / `Acquisition` (naming AS3–AS13).
- Tên ad / creative: tiền tố `[AI] ` + tên tự do; kiểm tra trước khi tạo ad: Page KidsPlaza, bài công khai, định dạng khớp (ad.md A7–A10).
- Mặc định ad: không gắn nút, tắt Advantage+ creative và multi-advertiser ads, Instagram `cuahangmevabekidsplaza`, `url_tags` UTM cố định (ad.md A4–A6, A11–A13).

**Quy tắc chờ người dùng chốt:**
- [ ] `tracking_specs` của ad (ad.md A5): người dùng đang xem xét. Đến khi chốt: không gửi. (`url_tags` đã chốt.)
- [ ] Mã tỉnh của Meta (`regions[].key`) cho 12 tỉnh có cửa hàng; thiếu thì chưa gửi được targeting. Người dùng hẹn làm sau → policy, adset S11.
- [ ] Pillar của các track ngoài `Category` và `SUP` → naming.
- [ ] Cảnh báo chung của agent (hẹn làm sau): gom cảnh báo bật từ 20:00 (adset S16), cuối tháng (campaign C18), vượt ngân sách tổng (C14).

**Việc của người dùng:**
- [ ] Cài đặt theo `docs/01-cai-dat.md`: system user Meta, project GCP `ops-agents`, các secret trong Secret Manager (nhập qua Console).
  Chưa có token nên chưa thử API thật.
- [ ] Đổi tên repo trên GitHub thành `mcp-facebook-ads` (Settings → Rename) và đổi tên thư mục local; Claude cập nhật `git remote` sau.
- [ ] Mở quyền trong `.claude/settings.json` để Claude sửa code (bỏ các dòng chặn `src/`, `cli.js`, `test/`, `package.json`,
  `package-lock.json`), và tự xoá `.claude/skills`, `.claude/agents`, hook `.halt` khi muốn bỏ hẳn phần local.
- [ ] Lọc thử tên ad chứa `[AI]` trên Ads Manager; nếu `[` `]` làm lỗi bộ lọc thì đổi tiền tố (ví dụ `AI_`).

**Chuyển sang MCP (docs/02-kien-truc.md mục 10):**
- [ ] Giai đoạn 0: gỡ `cli.js`, `src/panic.js`, `dotenv`, `.env.example`; config đọc Secret Manager; đổi `name` trong `package.json`
  thành `mcp-facebook-ads`, version `2.0.0`; tách lõi plan/apply khỏi terminal.
- [ ] Giai đoạn 1–4: MCP tool chỉ đọc + OAuth + connector; plan Firestore + `/approve` + `apply_plan` + `/halt`; tool đọc bài, liệt kê camp,
  sheet ngân sách; Cloud Scheduler.

**Code còn thiếu:**
- [ ] Tạo mới đang bị chặn: guard ở giai đoạn 1 cấm tạo mới, chưa cho gửi `spend_cap` ở campaign.
- [ ] Guard bắt tiền tố `[AI]` ở mọi đối tượng tạo mới; quy ước mới chỉ ở ad / creative. `panic` tắt campaign có `[AI]`; quy ước mới là tắt
  ad có `[AI]` (naming mục 7). Guard chưa kiểm tra `object_story_id` thuộc `META_PAGE_ID`. Code chưa đọc `policy.json` (bản nháp).
- [ ] Chưa có tool: đọc sheet ngân sách, liệt kê campaign, thêm ad set vào campaign có sẵn, đọc bài viết (định dạng), tra mã tỉnh, `audit`.
- [ ] Hạ ngân sách theo mốc và không chỉnh 2 ngày liền (S19) chỉ dựa vào Claude tự tuân thủ.
- [ ] Windows: `npm test` không mở rộng `test/*.test.js` với Node 20; tạm chạy
  `node --test test/guard.test.js test/scope.test.js test/tooling.test.js`. 3 test `.halt` / `panic` / `apply` lỗi `EPERM` (symlink).

## Quy trình bắt buộc cho MỌI thay đổi

1. `node cli.js plan <hành-động> …` — không ghi gì lên Meta.
2. Trình bày **bảng** từ output của plan: đối tượng, trường, giá trị cũ → mới, tiền VNĐ có dấu chấm ngàn,
   đường dẫn file plan, và nêu rõ nếu có `FORCE`.
3. **Dừng và chờ người dùng duyệt rõ ràng** (ví dụ "duyệt", "ok apply"). Im lặng, câu hỏi khác hay "để xem" KHÔNG phải là duyệt.
   Duyệt plan này không có nghĩa là duyệt plan khác.
4. Chỉ sau đó mới `node cli.js apply plans/<file>.json` đúng file đã duyệt.
5. Báo kết quả trung thực; nếu apply dừng giữa chừng, liệt kê cái đã làm/chưa làm, không tự chạy lại.

Đọc báo cáo (`check`, `report`, `analyze`) không cần duyệt. `/bao-cao` để báo cáo, `/tao-camp` để tạo camp.

## Cấm với agent

- Không gọi Marketing API trực tiếp (curl, wget, fetch, script tự viết, `node -e`…). Chỉ dùng `node cli.js`.
- **Bí mật chỉ qua Secret Manager.** Token Meta, ID tài khoản quảng cáo (và các ID nhạy cảm khác như Page ID) không bao giờ được
  ghi vào repo, gõ vào terminal, dán vào chat hay đặt làm tham số lệnh. Con người tự đưa giá trị vào Google Secret Manager; code đọc
  từ đó lúc chạy. Claude không đọc, in, hỏi, nhờ dán hay tự tạo giá trị bí mật, không đọc `.env` dưới bất kỳ hình thức nào.
  Thiếu bí mật thì nhờ người dùng tự thêm vào Secret Manager (trong lúc v1 chưa chuyển xong: tự điền `.env`).
- **Repo: Claude được toàn quyền** sửa mọi file, kể cả `src/`, `src/guard/`, `cli.js`, `test/`, `package.json`, `templates/`, `docs/`,
  `CLAUDE.md` (quyết định của người dùng 2026-12-22). Vẫn theo mục Git bên dưới, và sửa `src/guard/` thì phải có test và nêu rõ trong
  báo cáo để người dùng review.
- Vẫn không tự tạo hay sửa file plan trong `plans/`, không sửa `logs/`: plan chỉ được sinh bởi `node cli.js plan`, log là bằng chứng.
- Không dùng `--force` nếu người dùng chưa yêu cầu rõ ràng việc vượt bước 20% cho đúng đối tượng đó.
- Không chạy `node cli.js panic` — lệnh này chỉ dành cho con người.
- Nếu guard từ chối: báo lý do, đề xuất phương án hợp lệ (ví dụ tăng ngân sách theo nhiều bước ≤ 20% qua nhiều ngày). Không tìm cách lách.

## Khi bị `.halt` chặn

Nếu lệnh bị chặn vì file `.halt` (CLI thoát mã 3 hoặc hook chặn): **dừng mọi việc và báo người dùng**.
Không xoá/đổi tên `.halt`, không tìm cách vượt, không thử lệnh khác để "kiểm tra". Chỉ con người gỡ `.halt`.

## Lệnh (lõi v1, sẽ thay bằng MCP tool ở docs/02-kien-truc.md mục 5)

```
node cli.js check
node cli.js report  [--level campaign|adset|ad] [--days N | --since YYYY-MM-DD --until YYYY-MM-DD]
node cli.js analyze [--days N | --since … --until …]
node cli.js plan create-from-template <tên> --vars vars/<file>.json
node cli.js plan set-status <ACTIVE|PAUSED> <id> [id…]
node cli.js plan set-budget <id> <VNĐ> [--lifetime] [--force]
node cli.js apply plans/<file>.json        # chỉ sau khi người dùng duyệt; Claude Code sẽ hỏi xác nhận
npm test
```

## Git, versioning & commit

### Branch

- Mỗi major version có một branch phát triển `branch_{X}x`. Không commit thẳng lên `main`. Branch hiện tại: `branch_2x` (bản MCP); `branch_1x` là bản v1 chạy local.
- `main` = production; chỉ nhận code đã ổn định từ `branch_{X}x`.

### Push

- Push lên `branch_{X}x` tương ứng. Không push thẳng `main`, không force push.
- Trước khi push: `npm test` phải đạt, và không có token, `.env`, `plans/`, `logs/` trong commit.

### Versioning `X.Y.Z` (bắt đầu từ `1.0.0`)

| Phần | Tăng khi | Ví dụ | Reset |
|---|---|---|---|
| `X` (major) | Thay đổi **lớn về kiến trúc**: đổi quy trình plan/apply, đổi cơ chế guard, đổi cấu trúc file plan | `1.4.2 → 2.0.0` | `Y = 0`, `Z = 0`, mở branch mới `branch_{X}x` |
| `Y` (minor) | Thay đổi **vừa về tính năng**: thêm lệnh CLI, thêm template, thêm nền tảng hoặc nhóm quy tắc | `1.4.2 → 1.5.0` | `Z = 0` |
| `Z` (hotfix) | **Bản vá (hotfix)**: sửa lỗi nhỏ, không đổi tính năng | `1.4.2 → 1.4.3` | – |

- Bản phát hành chỉ tăng `Z` (`Z + 1`) gọi là **bản vá (hotfix)**.
- Nguồn version duy nhất: `version` trong `package.json`.
- Khi phát hành lên `main`: cập nhật `package.json` và gắn git tag `vX.Y.Z`.

### Commit message

- **Đúng một câu tiếng Anh hoàn chỉnh**, **bắt đầu bằng động từ ở thì quá khứ** (Added, Updated, Fixed, Refactored, Removed, Renamed, Moved…).
- **Không dùng bất kỳ dấu câu nào**: không dấu phẩy, chấm, chấm phẩy, hai chấm, gạch nối, ngoặc, không có dấu chấm cuối câu. Không dùng tiền tố kiểu `feat:` / `fix:`.
- Nối các ý bằng từ nối như `and`, `with`, `for`, `to`, `in`, `from`.
- Không viết tên file có dấu chấm (vd. `policy.json`) — mô tả bằng chữ (vd. `policy config`).
- Một commit = một thay đổi có ý nghĩa; nếu câu cần quá nhiều `and` thì tách commit.
- **Không thêm bất kỳ dòng trailer nào** (kể cả `Co-Authored-By` ghi credit Claude) — message chỉ gồm đúng một câu.

Ví dụ đúng:

```
Added guard scope that limits agent changes to Category campaigns
Updated naming rules with English month codes for campaign names
```

Ví dụ sai:

```
feat: add guard scope              # tiền tố + không phải thì quá khứ
Added guard scope, naming rules    # dấu phẩy
Fixed bug.                         # dấu chấm + không đủ ý
```
