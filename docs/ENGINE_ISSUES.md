# Vấn đề còn lại của engine trận đánh

Kiểm tra ngày 2026-11-11, trên nhánh `feature/world-map-and-empire-systems`, gồm cả các thay đổi chưa commit
(tường thật khi cướp thành, đánh tiền đồn bằng tay, phòng thủ trực tiếp, xem trận).

Phạm vi: `packages/battle-engine`, cùng phần máy chủ và client chạy engine (`apps/game-api/src/modules/army`,
`apps/web-game/src/game/battle`, `BattlefieldScreen`). Cân bằng số liệu để sau, nên không nằm ở đây.

Đã kiểm tra lại và vẫn đúng:
- **Tất định:** cùng đầu vào luôn ra cùng trận. Lưu trận ra JSON giữa chừng rồi chạy tiếp vẫn ra đúng
  fingerprint: thử 700 tick, có tường và máy công thành. Trận cướp trực tiếp thật không lệch lần nào.
- **Tốc độ:** 60 đạo quân mất khoảng 0,1 ms một tick, 400 đạo khoảng 0,9 ms, 800 đạo khoảng 3,8 ms.
  Một trận 800 đạo chiếm khoảng 4% một nhân CPU.
- **Dữ liệu lạ:** lệnh sai dạng, `NaN`, id không có thật đều bị bỏ qua, không làm sập engine.

Mức độ được ghi trong tiêu đề từng mục: **Cao** làm sai kết quả trận hoặc mở đường gian lận; **Vừa** là lỗi
lối chơi người chơi sẽ gặp; **Thấp** là rủi ro nhỏ hoặc chỗ cần dọn.

---

## Cao

### 1. Kỹ năng hồi máu của tướng sửa được tường, cổng, tháp và trung tâm

- **Hiện tượng:** `skillTargets` lấy mọi đạo phe mình trong vòng tròn, kể cả công trình. Kỹ năng hồi máu vì
  vậy sửa luôn tường và cổng. Máy chỉ huy còn *ưu tiên* hồi cho cổng đang vỡ, vì cổng là "đạo" mất máu nặng nhất.
- **Bằng chứng:** cổng 10.000 máu bị đánh còn 2.000. Một lần hồi 30% đưa nó lên 5.000. `chooseOrders` của
  phe thủ tự chọn đúng lần hồi đó.
- **Hậu quả:** trong công thành và cướp thành, tướng thủ ngồi sau cổng có thể giữ cổng gần như mãi.
- **Chỗ:** `engine.ts` `skillTargets` và `cast`; `ai.ts` `chooseCast`.
- **Sửa:** bỏ qua `isStructure(squad)` trong `skillTargets`.

### 2. Client biết trước tương lai của trận tự chỉ huy

- **Hiện tượng:** trong trận người chơi chỉ huy một mình (trại quân, tiền đồn, và cướp thành khi WebSocket
  tắt), client nhận toàn bộ `state`, kể cả `rng`. Có bản sao engine trong tay, kẻ gian có thể thử trước nhiều
  cách ra lệnh ở máy mình, rồi chỉ gửi cách thắng đẹp nhất. Máy chủ chỉ chặn việc *gửi* lệnh vượt quá đồng hồ
  thật; nó không chặn việc tính trước ở máy người chơi.
- **Chỗ:** `field-battle.service.ts` `describe` (gửi `state.rng`); cách thiết kế lockstep nói chung.
- **Sửa (chọn một):**
  - Máy chủ đổi hạt giống may rủi ở mỗi checkpoint và chỉ gửi hạt mới sau khi nhận lệnh. Client vẫn vẽ được,
    nhưng không đoán được quá vài giây.
  - Hoặc chạy cả trận tự chỉ huy trên máy chủ như trận trực tiếp.
- **Ghi chú:** trận trực tiếp (chiến tranh, cướp thành) ít bị hơn, vì máy chủ giữ đồng hồ. Người chơi vẫn đoán
  trước được vài tick, và vẫn thấy hết lệnh của đối phương (xem mục 9).

### 3. Lính và tướng của thành bị cướp không bị giữ lại trong lúc đánh

- **Hiện tượng:** khi trận cướp đã dựng (bằng tay hoặc trực tiếp), lính và tướng ở nhà đã nằm trong trận. Chủ
  thành vẫn có thể gửi họ đi hành quân nơi khác ngay giữa trận.
- **Hậu quả:**
  - Lúc ghi sổ, số lính chết bị trừ vào số lính *còn ở nhà*, có chặn ở 0. Lính chết của nhóm đã đi khỏi
    vì vậy biến mất: không ai mất lính.
  - Tướng đã đi khỏi vẫn nhận máu và mana từ trận.
  - Vì thế có thể "rút quân ma": để máy đánh bằng lính đã rời thành.
- **Chỗ:** `march.service.ts` `raidOnArrival` (nhánh `field`) và `depart` (không kiểm tra thành đang bị đánh).
- **Sửa:** khi trận cướp đã mở, chặn `depart` lấy lính hay tướng của thành đó. Hoặc đánh dấu số lính đã vào
  trận rồi trừ đúng từ đó.

---

## Vừa

### 4. Lệnh đi tới chỗ không tới được làm đạo quân đứng chết

- **Hiện tượng:**
  - Lệnh `MOVE` tới một điểm không bao giờ tới được (nằm trên tường, hoặc sau tường còn nguyên) giữ nguyên
    mãi. Đạo quân đứng ép vào tường.
  - Đạo quân đang `MOVE` thì không đánh trả ai.
  - Nó cũng không phá cổng: nhánh `MOVE` bỏ qua `way.wall`, chỉ nhánh tấn công mới phá tường.
- **Bằng chứng:** 100 bộ binh được lệnh đi tới (1400, 300) trên tường. Sau 400 tick nó vẫn ở `MOVE`, đứng ở
  x = 1370, và chết hết dưới tên của cung thủ thủ thành.
- **Tệ hơn:** máy chỉ huy chỉ ra lệnh cho đạo đang `IDLE`. Bấm "Giao cho máy" không cứu được đạo này. Đạo đang
  `HOLD` ở xa cũng vậy.
- **Chỗ:** `engine.ts` nhánh `MOVE` trong `step`; `ai.ts` `chooseOrders` (bỏ qua mọi lệnh khác `IDLE`).
- **Sửa:**
  - Lệnh `MOVE` bị tường chặn mà không có đường vòng thì phá tường, như lệnh tấn công.
  - Hoặc huỷ lệnh khi đứng yên quá N tick.
  - Khi người chơi giao cho máy, đưa mọi đạo của họ về `IDLE` (giữ `RETREAT` nếu muốn).

### 5. Mỗi lần ghi sổ trận làm đứng mọi trận trực tiếp khác

- **Hiện tượng:** `loop` có cờ `busy` và chạy tuần tự. Mỗi lần một trận kết thúc, `finish` chờ ghi sổ xong
  (`bookLive` hoặc `raidOnArrival`, mỗi cái là một transaction có thể kéo dài nhiều giây). Trong lúc đó mọi trận
  khác không chạy tick nào. Xong thì chúng chạy dồn một mạch cho kịp đồng hồ: người chơi thấy trận khựng lại rồi
  tua nhanh.
- **Chỗ:** `live-battle.service.ts` `loop`, `advance`, `finish`.
- **Sửa:** ghi sổ ngoài vòng lặp. Ví dụ đánh dấu `finishing`, đưa vào hàng đợi rồi xử lý song song, không
  `await` trong `advance`.

### 6. Cướp thành luôn đánh trực tiếp, kể cả khi `combat.live.enabled` tắt

- **Hiện tượng:** cướp thành chỉ xét WebSocket có chạy hay không (`liveBattles.available`), không đọc
  `combat.live.enabled`. Tắt chế độ trực tiếp trong config vẫn không tắt được cướp thành trực tiếp, chỉ đặt
  `LIVE_BATTLES=off` mới tắt được.
- **Chỗ:** `march.service.ts` `defensible`.
- **Sửa:** `defensible` đọc thêm `liveSettings(config).enabled`, hoặc thêm một cờ riêng như
  `combat.live.raids`.

### 7. Máy công thành và lính không đi quanh nhau thật sự

- **Hiện tượng:** các đạo quân chỉ dạt nhẹ ra khi đứng sát nhau, và chỉ khi không có địch gần. Khi đang đánh,
  nhiều đạo chồng lên nhau ở cùng một điểm.
  - Ở cổng thành, cả đội hình dồn vào một chỗ.
  - Ở chiến trường mở, cung thủ đứng lẫn trong bộ binh.
- **Ghi chú:** trùng mục 5 ("chiến trường còn đơn giản") của danh sách lần trước. Ghi lại vì có tường thì lộ
  rõ hơn.
- **Chỗ:** `engine.ts` vòng "Friends standing on each other's toes".

---

## Thấp

### 8. Socket trận trực tiếp không giới hạn cỡ và tần suất tin nhắn

- **Hiện tượng:**
  - `WebSocketServer` dùng `maxPayload` mặc định, khoảng 100 MB một tin.
  - `order` có giới hạn, nhưng `watch` và `resync` thì không. Mỗi `resync` gửi lại toàn bộ trạng thái trận.
    Một client cứ gửi liên tục là bắt máy chủ đẩy ra rất nhiều dữ liệu.
  - `watch` mỗi lần đều đọc DB (thành viên bang).
- **Chỗ:** `live-battle.service.ts` `onApplicationBootstrap`, `receive`.
- **Sửa:** đặt `maxPayload` khoảng 16 KB; giới hạn `resync` và `watch` vài lần mỗi giây cho mỗi kết nối.

### 9. Không có sương mù chiến tranh

- **Hiện tượng:** mọi client trong trận trực tiếp nhận lệnh của mọi người, kể cả đối phương: điểm đến của
  `MOVE`, mục tiêu của `ATTACK`. Chỉ cần đọc frame là biết địch định làm gì. Đây là cái giá của lockstep.
- **Sửa (nếu cần):**
  - Chỉ gửi kết quả (vị trí sau mỗi tick) cho phe kia, không gửi lệnh. Việc này phải bỏ lockstep cho phe đó.
  - Hoặc chấp nhận như hiện tại và ghi vào tài liệu thiết kế.

### 10. Tầm đánh cận chiến phụ thuộc ngầm vào độ dày tường

- **Hiện tượng:** hai phe ép vào hai mặt tường cách nhau 60 (`wallThickness` 30 nhân hai). Hiện tầm xa nhất
  của cận chiến là giáo binh, 55, nên không ai đánh xuyên tường được. Nếu config `combat.field.rules.profiles`
  nâng tầm một loại cận chiến lên 60 trở lên, loại đó sẽ đánh xuyên tường mà không có cảnh báo nào.
- **Sửa:** `rulesFromConfig` báo lỗi hoặc tự nâng `wallThickness` lên quá nửa tầm cận chiến lớn nhất. Ngoài
  ra có thể thêm một test.

### 11. Máu dưới 1 khiến đạo quân chết ngay từ đầu

- **Hiện tượng:** `deploy` làm tròn xuống `hp` của mỗi lính. Lính có `hp` 0,5 thành `unitHp` 0 và bị coi là
  chết hết ngay từ đầu, mất toàn bộ trong báo cáo. Hiện lính thật có ít nhất 60 máu nên chưa gặp. Tướng bị
  thương còn rất ít máu có thể gặp.
- **Sửa:** dùng `Math.max(1, Math.floor(hp))`, hoặc bỏ hẳn đạo có `hp` dưới 1 khi dựng trận.

### 12. Hai người mở trận cướp cùng lúc làm tướng uống thuốc hai lần

- **Hiện tượng:** `openLiveRaid` kiểm tra trận đã có chưa, rồi mới gọi `fieldLeaders` (tướng của phe cướp uống
  thuốc). Nếu kẻ cướp và chủ thành bấm cùng lúc, cả hai lệnh đều qua bước kiểm tra. Tướng uống hai lần, trong
  khi chỉ một trận được tạo.
- **Sửa:** tạo hàng `live_battles` trước, dùng ràng buộc unique để giữ chỗ, rồi mới cho tướng uống.

---

## Những gì còn thiếu (đã biết từ trước)

- **Chủ tiền đồn** chưa tự chỉ huy phòng thủ được; tiền đồn bị đánh thì máy thủ.
- **Người xem đã rời trận** rồi vào lại sau khi trận kết thúc thì chỉ bang tấn công nhận được kết quả.
  Bang giữ nơi đó sẽ thấy "Trận đánh không còn diễn ra".
- **Chưa thử thật trên server dev:**
  - công thành hai người có tường;
  - xem trận khi không có quân (mới có unit test).
- **Chỉ chạy được một máy chủ API:** trận trực tiếp nằm trong bộ nhớ của một tiến trình.
- **Chiến trường đơn giản:** không có địa hình, đội hình hay sĩ khí. Tướng không hồi mana trong trận.
- **Cân bằng:** để sau, theo lời bạn. Đáng xem nhất:
  - lính không có máy công thành gần như không phá nổi tường của thành người chơi trong 180 giây;
  - đạo trấn thủ 8000 lính Imperial của thành FAMOUS quá mạnh.

## Đề xuất thứ tự sửa

1. **Mục 1:** một dòng, ảnh hưởng thẳng tới công thành.
2. **Mục 4:** lỗi người chơi gặp ngay khi bấm nhầm chỗ, và "Giao cho máy" không cứu được.
3. **Mục 3:** chặn gửi quân trong lúc thành đang bị đánh.
4. **Mục 5 và 6:** đều nhỏ, ở phía máy chủ.
5. **Mục 2:** cần quyết định thiết kế trước (đổi hạt giống may rủi, hay đánh trên máy chủ).
6. **Các mục Thấp:** làm dần.
