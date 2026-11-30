# ⚔️ HỆ THỐNG HUY HIỆU XẾP HẠNG PVP (PVP ARENA RANK BADGES)

**Vị trí lưu trữ:** `frontend/public/assets/ranks/` (Core UI Asset, định dạng PNG tách nền trong suốt, tỉ lệ 1:1, tải tức thì không phụ thuộc CDN).

### Danh mục 13 Huy hiệu Xếp hạng chính thức:

| STT | Cấp Rank | Bậc | File UI (`/assets/ranks/`) | Linh vật đại diện | Chất liệu & Kiểu dáng Khiên | Ý nghĩa / Biểu trưng |
| :---: | :--- | :---: | :--- | :--- | :--- | :--- |
| 1 | **Đồng (Bronze)** | — | `rank-bronze.png` | **Chiến Binh Spartan** | Đồng đỏ & đồng cổ nguyên khối / Khiên tam giác tối giản | Tinh thần chiến binh sơ khởi, dũng cảm bước vào đấu trường. |
| 2 | **Bạc (Silver)** | — | `rank-silver.png` | **Đại Bàng Bạc** | Bạc 925 & bạch kim phay xước / Khiên tam giác dứt khoát | Tầm nhìn sắc bén, sự nhanh nhạy và đôi cánh vươn cao. |
| 3 | **Vàng (Gold)** | — | `rank-gold.png` | **Bò Tót Vàng** | Vàng ròng 24k cơ bắp nguyên khối / Khiên tam giác vàng | Sức mạnh kiên định, sự vững chãi và năng lượng hừng hực. |
| 4 | **Bạch Kim (Platinum)** | — | `rank-platinum.png` | **Sói Đầu Đàn** | Bạch kim sáng bóng + 1 rãnh vi mạch neon cyan / Khiên ngũ giác | Bản lĩnh thủ lĩnh, sắc lạnh và tư duy chiến thuật đỉnh cao. |
| 5 | **Lam Ngọc (Sapphire)** | **Bậc 1** | `rank-sapphire-1.png` | **Báo Săn Lam Ngọc** | Tinh thể Sapphire xanh hoàng gia / Khiên lục giác tinh thể | Tốc độ phản xạ thần tốc, dứt khoát trong từng câu hỏi. |
| 6 | | **Bậc 2** | `rank-sapphire-2.png` | **Hổ Xanh Lam Ngọc** | Tinh thể Sapphire gầm vang / Khiên lục giác tinh thể | Uy lực bộc phá mãnh liệt, áp đảo đấu trường. |
| 7 | **Lục Bảo (Emerald)** | **Bậc 1** | `rank-emerald-1.png` | **Sư Tử Hoàng Gia** | Ngọc Lục Bảo + vương miện vàng / Khiên bát giác Emerald-cut | Chúa sơn lâm làm chủ đấu trường, phong thái vương giả. |
| 8 | | **Bậc 2** | `rank-emerald-2.png` | **Bảo Tượng Hoàng Gia** | Ngọc Lục Bảo + đôi ngà ngọc & vương miện / Khiên bát giác Emerald-cut | Trí tuệ uyên bác, ký ức siêu phàm ("An Elephant Never Forgets"). |
| 9 | **Kim Cương (Diamond)** | **Bậc 1** | `rank-diamond-1.png` | **Kỳ Lân Pegasus Pha Lê** | Kim cương giác cắt tinh khiết / Khiên thoi kim cương (Rhombus) | Sự thuần khiết, thanh cao và khí phách kiêu hãnh. |
| 10 | | **Bậc 2** | `rank-diamond-2.png` | **Phượng Hoàng Pha Lê** | Kim cương tán sắc cầu vồng / Khiên giác cắt kim cương đa diện | Sự hoàn mỹ, bất tử và hào quang tỏa sáng rực rỡ. |
| 11 | **Đại Sư (Master)** | **Bậc 1** | `rank-master-1.png` | **Đại Pháp Sư Vũ Trụ** | Hắc diện thạch (Obsidian) & Vàng thần thoại / Vương Huy 8 cánh | Đỉnh cao tri thức nhân loại, làm chủ ma pháp ngôn từ. |
| 12 | | **Bậc 2** | `rank-master-2.png` | **Thần Long Phương Đông** | Rồng châu Á uốn lượn ngậm ngọc vũ trụ / Vương Huy 8 cánh | Linh khí trời đất, trí tuệ thần thánh và sự trường tồn. |
| 13 | | **Bậc 3** | `rank-master-3.png` | **Hắc Long Phương Tây** | Rồng khổng lồ sải cánh 4 chân thở lửa / Vương Huy 8 cánh | Đỉnh cao tối thượng của PvP Arena, biểu tượng kẻ bất bại! |

---

# 🏆 HỆ THỐNG NHIỆM VỤ, THÀNH TỰU & BỘ SƯU TẬP (QUESTS, ACHIEVEMENTS & COLLECTIONS)

## 1. Cơ chế Nhiệm vụ (Quests) & Giới hạn 3 nhiệm vụ hoạt động
- Bảng định nghĩa nhiệm vụ `daily_goal_definitions` hỗ trợ hai chu kỳ `DAILY` (hàng ngày) và `WEEKLY` (hàng tuần), thưởng **LexiCoin** và **EXP** (hiển thị với icon `Zap`).
- Hệ thống áp dụng giới hạn cứng **tối đa 3 nhiệm vụ `DAILY` và 3 nhiệm vụ `WEEKLY`** có `is_active = TRUE` cùng lúc (`MAX_ACTIVE_GOALS_PER_TYPE = 3`). Admin muốn bật nhiệm vụ thứ 4 phải tắt bớt 1 nhiệm vụ đang hoạt động qua trang quản trị `Shop & Gamification` (`AdminEconomyView.tsx`).
- API `GET /api/admin/gamification/metrics` trả về **Metric Registry** tách biệt hai nhóm chỉ số: nhóm hoạt động lặp lại cho Nhiệm vụ (`GOAL`: `pvp_match_played`, `pvp_win`, `vocab_studied`, `shadowing_sentences`, `shadowing_high_score` >= 90%, `shadowing_minutes_studied`, `lessons_completed`, `total_coin_spent`) và nhóm cột mốc dài hạn dành riêng cho Thành tựu (`ACHIEVEMENT`: `current_streak`, `total_active_days`, `user_level`, `pvp_win_streak`, `collection_completed` và `collection_items:<collection_id>`).

## 2. Cơ chế Thành tựu (Achievements) & Nhận thưởng Kim cương
- Bảng `user_achievements` bổ sung hai cột `is_claimed BOOLEAN NOT NULL DEFAULT FALSE` và `claimed_at TIMESTAMP NULL` (trong `backend/database/migration_gamification_rewards.sql`) để tách riêng trạng thái **đã mở khóa** (`is_unlocked = TRUE`) khỏi trạng thái **đã nhận thưởng** (`is_claimed = TRUE`).
- Thành tựu đã hoàn thành nhưng chưa nhận thưởng sẽ hiển thị hiệu ứng thẻ sáng lấp lánh (`.achievement-unclaimed-card`) cùng nút **Nhận thưởng** (mức thưởng tối thiểu từ **10 Kim cương** trở lên, kèm Coin và EXP). Khi người dùng bấm nhận, hệ thống mở modal xác nhận và gọi `POST /api/gamification/achievements/claim/:achievementId` (ACID Transaction với `FOR UPDATE`), kích hoạt pháo hoa (`triggerAchievementConfetti`) rồi đưa thẻ về trạng thái tĩnh với vòng tròn tiến trình `100%` (`AchievementProgressRing`).
- Hàm `syncUserAchievementSnapshots` trong `gamification-repository.ts` tự động đồng bộ tiến trình thực tế cho các thành tựu bộ sưu tập qua metric `collection_items:<collection_id>` (đếm đúng số vật phẩm đang sở hữu trên tổng vật phẩm của bộ sưu tập tương ứng), chuỗi ngày học (`current_streak`), cấp độ (`user_level`) và chuỗi thắng PvP (`pvp_win_streak`).

## 3. Giao diện Bộ sưu tập (Collections Vault) & Chống Spoil Ảnh
- Giao diện `AchievementsView.tsx` sử dụng thanh chuyển tab mượt `SegmentedTabBar` cho 4 tab chính (`Quests`, `Achievements`, `Collections`, `Leaderboard`) và `UnderlineTabBar` cho bộ lọc danh mục con trong `Achievements`.
- Vật phẩm trong Bộ sưu tập được tách thành 3 trạng thái rõ ràng thông qua component `MysteryLockedArtwork`:
  - **`OWNED`**: Đã sở hữu — hiển thị nguyên vẹn hình ảnh và trạng thái trang bị.
  - **`UNLOCKED_UNOWNED`**: Đủ cấp độ mở khóa nhưng chưa mua — hiển thị hình ảnh rõ nét, nhãn trạng thái **Chưa sở hữu** (không kèm icon ổ khóa/chấm tròn) và nút **"Đến cửa hàng"** (Right Arrow).
  - **`LOCKED`**: Chưa đạt cấp độ yêu cầu — sử dụng màn che ẩn họa tiết thay vì chỉ làm mờ nhẹ ảnh gốc, ngăn người dùng xem trước (spoil) toàn bộ artwork cấp cao tới Level 120.
- Lưới hiển thị Avatar trong mỗi bộ sưu tập chừa sẵn tối đa **6 ô/hàng**, hỗ trợ mở rộng thêm asset về sau.

## 4. Danh sách Bộ sưu tập (14 Collections)

## 🏜️ Collection 1: Kẻ Du Mục Sa Mạc (Desert Nomads)
*Đây là vùng đất khởi đầu, khô cằn nhưng ẩn chứa sức sống mãnh liệt.*
- **Cặp 1 (Tier 1 - Cơ bản):** Lạc đà (Camel) — Ốc đảo xanh mát giữa biển cát (Desert Oasis).
- **Cặp 2 (Tier 2 - Khá):** Cáo Fennec tai to (Fennec Fox) — Đồi cát vàng ươm kéo dài bất tận dưới ánh hoàng hôn (Golden Dunes at Sunset).
- **Cặp 3 (Tier 3 - Hiếm):** Rắn đuôi chuông (Rattlesnake) — Hẻm núi đá đỏ khô cằn (Red Rock Canyon).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Đại bàng sa mạc (Desert Falcon) — Tàn tích đền thờ cổ đại bị bão cát vùi lấp một nửa (Sand-buried Ancient Ruins).

## 🌊 Collection 2: Đại Dương Sâu Thẳm (Deep Ocean)
*Chủ đề khám phá từ mặt nước xuống tận đáy biển sâu.*
- **Cặp 1 (Tier 1 - Cơ bản):** Rùa biển (Sea Turtle) — Rạn san hô rực rỡ dưới ánh nắng (Coral Reef).
- **Cặp 2 (Tier 2 - Khá):** Cá voi xanh (Blue Whale) — Khung cảnh: Mặt biển mở (Open Sea) đang dậy sóng, xa xa là một bầu trời bão táp vĩ đại (Dramatic Stormy Sky).
- **Cặp 3 (Tier 3 - Hiếm):** Cá heo (Dolphin) — Rừng tảo bẹ khổng lồ dưới đáy biển lấp lánh tia nắng mặt trời (Kelp Forest).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Cá voi sát thủ (Orca) — Rãnh đại dương sâu thẳm, đen kịt nhưng được thắp sáng bởi hàng ngàn rặng san hô sinh học (Abyssal Trench).

## 🌲 Collection 3: Thâm Sơn Cùng Cốc (Mystic Jungle)
*Một khu rừng nhiệt đới đầy bí ẩn và hoang dã.*
- **Cặp 1 (Tier 1 - Cơ bản):** Vẹt Macaw (Macaw) — Vòm cây cổ thụ rậm rạp đâm xuyên tầng mây (Canopy of Ancient Trees).
- **Cặp 2 (Tier 2 - Khá):** Ếch phi tiêu độc (Poison Dart Frog) — Thảm thực vật nhiệt đới với những cây nấm khổng lồ, sặc sỡ (Giant Flora).
- **Cặp 3 (Tier 3 - Hiếm):** Hổ vằn Bengal (Bengal Tiger) — Một thác nước hùng vĩ giấu mình sâu trong rừng rậm (Hidden Jungle Waterfall).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Báo đen (Black Panther) — Ngôi đền cổ của người Maya/Inca bị rễ cây cổ thụ nuốt chửng (Overgrown Mayan Temple).

## ❄️ Collection 4: Kỷ Băng Hà (Arctic Tundra)
*Thế giới của tuyết trắng, băng giá và những hiện tượng kỳ ảo.*
- **Cặp 1 (Tier 1 - Cơ bản):** Chim Cánh Cụt (Penguin) — Vách băng khổng lồ sừng sững trên mặt biển (Giant Ice Cliffs).
- **Cặp 2 (Tier 2 - Khá):** Cú Tuyết (Snowy Owl) — Cánh đồng tuyết trắng xóa bất tận dưới bầu trời đêm (Endless White Tundra).
- **Cặp 3 (Tier 3 - Hiếm):** Chó Husky/Malamute — Rừng thông phủ đầy tuyết trắng xóa (Snowy Pine Forest).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Sói Tuyết (Arctic Wolf) — Đỉnh núi tuyết rực sáng dưới dải ánh sáng Cực quang (Aurora Borealis).

## 🔮 Collection 5: Vương Quốc Pha Lê (Crystal Caverns)
*Để dành cho những Level siêu cao, mang hơi hướng Fantasy (Viễn tưởng).*
- **Cặp 1 (Tier 1 - Cơ bản):** Kỳ Giông (Axolotl) — Sông ngầm thạch anh tím (Amethyst Underground River).
- **Cặp 2 (Tier 2 - Khá):** Dơi Bạch Tạng (Albino Bat) — Vòm hang động lấp lánh tinh thể lưu huỳnh vàng (Yellow Sulfur Cave Vault).
- **Cặp 3 (Tier 3 - Hiếm):** Cua Đá Mù (Blind Cave Crab) — Rừng cột thạch nhũ pha lê khổng lồ chĩa từ dưới lên (Crystal Stalagmite Forest).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Thằn Lằn Dung Nham (Lava Salamander) — Hồ dung nham xanh rực sáng dưới đáy hang (Glowing Blue Lava Lake).

## ☁️ Collection 6: Bầu Trời (Sky Realm)
*Môi trường của mây trắng, các tầng không khí, bão tố và ánh sáng mặt trời.*
- **Cặp 1 (Tier 1 - Cơ bản):** Chim Nhạn (Swallow) — Những đám mây trắng xốp bồng bềnh (Fluffy Cumulus Clouds).
- **Cặp 2 (Tier 2 - Khá):** Bồ Nông (Pelican) — Quần đảo lơ lửng trên không trung (Floating Islands).
- **Cặp 3 (Tier 3 - Hiếm):** Đại bàng hói (Bald Eagle) — Biển mây rực rỡ dưới ánh hoàng hôn (Sunset Sea of Clouds).
- **Cặp 4 (Tier 4 - Siêu Hiếm):** Chim Cắt Lớn (Peregrine Falcon) — Tâm bão sét với những đám mây đen cuồn cuộn cuộn xoáy (Eye of a Thunderstorm).

## 🐊 Collection 7: Đầm Lầy (Misty Swamplands)
*Môi trường hoang dã, ẩm ướt, đầy sương mù, bí ẩn và rêu phong.*
- **Cặp 1 (Tier 1 - Cơ bản):** Cò Trắng (Egret) — Cánh đồng cỏ lau bên bờ lạch (Reed Field).
- **Cặp 2 (Tier 2 - Khá):** Rùa Cá Sấu (Snapping Turtle) — Rừng ngập mặn với hệ thống rễ cây đan chằng chịt (Mangrove Roots).
- **Cặp 3 (Tier 3 - Hiếm):** Cóc Khổng Lồ (Goliath Frog) — Khu đầm lầy âm u phủ kín sương mù dày đặc (Misty Swamp).
- **Cặp 4 (Tier 4 - Siêu Hiếm):** Cá Sấu Mõm Ngắn (Alligator / Crocodile) — Tàn tích một chiếc thuyền hơi nước hoen gỉ bị bỏ hoang giữa đầm lầy rêu phong (Abandoned Sunken Steamboat).

## 🦁 Collection 8: Thảo Nguyên Châu Phi (African Savanna)
*Vùng đất của ánh hoàng hôn rực rỡ, những cây cổ thụ bao báp và nhịp sống hoang dã hùng vĩ.*
- **Cặp 1 (Tier 1 - Cơ bản):** Hươu Cao Cổ (Giraffe) — Cây bao-báp khổng lồ sừng sững giữa thảo nguyên (Giant Baobab Tree).
- **Cặp 2 (Tier 2 - Khá):** Ngựa Vằn (Zebra) — Dòng sông Serengeti mùa thú di cư vượt lũ (Serengeti River Crossing).
- **Cặp 3 (Tier 3 - Hiếm):** Báo Săn Cheetah (Cheetah) — Cánh đồng cỏ savanna vàng xào xạc trong gió chiều tà (Golden Savanna at Sunset).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Sư Tử Bờm Đen (Black-maned Lion) — Mỏm đá vương quyền nhìn bao quát toàn bộ thảo nguyên lúc chạng vạng (Pride Rock at Twilight).

## 🏔️ Collection 9: Đỉnh Núi Hùng Vĩ (Mighty Mountain Peaks)
*Thế giới của những vách đá dựng đứng, thung lũng tuyết và không khí trong lành đỉnh cao.
- **Cặp 1 (Tier 1 - Cơ bản):** Sơn Dương Sừng Cong (Alpine Ibex) — Thung lũng hoa dại nở rộ bên hồ nước trong vắt phẳng lặng (Alpine Meadow & Mirror Lake).
- **Cặp 2 (Tier 2 - Khá):** Gấu Nâu Grizzly (Grizzly Bear) — Dòng suối đá cuội cuồn cuộn mùa cá hồi vượt thác (Rushing Mountain Stream).
- **Cặp 3 (Tier 3 - Hiếm):** Báo Tuyết (Snow Leopard - "Bóng ma dãy Himalaya") — Hẻm vực băng tuyết cheo leo hùng vĩ (Glacial Mountain Ridge).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Đại Bàng Vàng Hoàng Đế (Golden Eagle) — Đỉnh núi tuyết nhọn hoắt chọc thủng biển mây đón ánh bình minh rực rỡ (Sunlit Peak Above the Sea of Clouds).

## 🎋 Collection 10: Rừng Trúc Phương Đông (Mystic Orient)
*Không gian thơ mộng, thiền định, suối reo và sương sớm.
- **Cặp 1 (Tier 1 - Cơ bản):** Gấu Trúc Đỏ (Red Panda - siêu dễ thương) — Cây cầu gỗ rêu phong bắc qua con suối nhỏ róc rách (Mossy Wooden Bridge over Brook).
- **Cặp 2 (Tier 2 - Khá):** Hạc Tiên Đầu Đỏ (Red-crowned Crane) — Đầm sen mù sương phẳng lặng lúc rạng đông (Misty Lotus Pond at Dawn).
- **Cặp 3 (Tier 3 - Hiếm):** Gấu Trúc Khổng Lồ (Giant Panda) — Rừng trúc xanh ngút ngàn đung đưa trong sương sớm (Endless Emerald Bamboo Sea).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Hổ Trắng Amur (White Siberian Tiger) — Thác nước đóng băng giữa rừng tuyết phủ trắng xóa (Frozen Waterfall in Winter Bamboo Forest).

## 🏡 Collection 11: Bạn Đồng Hành Ấm Áp (Cozy Companions)
*Chủ đề chữa lành (healing), ấm cúng, đem lại cảm giác bình yên như ở nhà.
- **Cặp 1 (Tier 1 - Cơ bản):** Mèo Mướp Vàng (Golden Tabby Cat) — Bậu cửa sổ gỗ ngập tràn ánh nắng sớm với vài chậu sen đá (Sunlit Window Sill).
- **Cặp 2 (Tier 2 - Khá):** Chó Shiba Inu (Shiba Cười) — Con đường công viên mùa thu ngập tràn lá phong vàng rơi (Autumn Park with Golden Leaves).
- **Cặp 3 (Tier 3 - Hiếm):** Chó Golden Retriever (Hiền lành & Trung thành) — Hiên nhà gỗ ấm cúng bên lò sưởi bập bùng lửa ấm ngày đông (Cozy Fireplace Living Room).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Mèo Ba Tư Trắng Quý Phái (Fluffy White Aristocrat Cat) — Thư viện cổ kính bằng gỗ sồi với những giá sách cao chạm trần và ghế nhung (Vintage Classical Library).

## 🌾 Collection 12: Trang Trại Đồng Quê (Peaceful Farm)
*Vùng thôn quê thanh bình châu Âu với đồi cỏ xanh ngắt và cối xay gió.
- **Cặp 1 (Tier 1 - Cơ bản):** Cừu Bông (Fluffy Sheep) — Những ngọn đồi cỏ xanh uốn lượn với hàng rào gỗ trắng (Rolling Green Pastures).
- **Cặp 2 (Tier 2 - Khá):** Ngựa Nâu Bờm Gió (Chestnut Horse) — Cánh đồng hoa oải hương tím ngát bên cối xay gió cổ kính (Lavender Field & Windmill).
- **Cặp 3 (Tier 3 - Hiếm):** Chó Chăn Cừu Border Collie — Cánh đồng lúa mì vàng óng ả mùa thu hoạch lúc hoàng hôn (Golden Wheat Farm at Sunset).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Bò Sữa Cao Nguyên Scotland (Highland Cow với mái tóc siêu ngầu) — Đỉnh đồi phủ sương mù mờ ảo nhìn xuống thung lũng xanh mướt (Misty Highlands Hilltop).

## 🌆 Collection 13: Đô Thị Cyberpunk (Neo-Metropolis 2099)
*Thế giới tương lai ngập tràn ánh đèn Neon, biển hiệu Hologram và mưa đêm công nghệ.
- **Cặp 1 (Tier 1 - Cơ bản):** Mèo Cơ Khí Neon (Cyber Cat) với mắt thấu kính camera và viền tai phát sáng — Con hẻm tương lai ngập ánh đèn Neon phản chiếu trên mặt đường ướt mưa (Rainy Cyberpunk Neon Alley).
- **Cặp 2 (Tier 2 - Khá):**  Quạ Do Thám Điện Tử (Cyber Raven) với đôi cánh sợi carbon và mắt quét laser xanh — Đỉnh tháp chọc trời nhìn xuống mạng lưới xa lộ trên không (Skyscraper Antennas over Skyway).
- **Cặp 3 (Tier 3 - Hiếm):** Chó Săn Bionic Doberman bọc giáp titan đen phay xước viền chỉ đỏ neon — Sảnh đón trạm tàu đệm từ Hyperloop hiện đại (Hyperloop Maglev Station).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Báo Săn Cơ Khí Cyberpunk (Cyber Cheetah) với khung xương trợ lực siêu tốc và lõi năng lượng phát sáng — Toàn cảnh đại đô thị tương lai rực rỡ từ sân đỗ phi thuyền trên tầng thượng (Penthouse Rooftop View of Neo-Metropolis).

## 🚀 Collection 14: Tiền Đồn Vũ Trụ (Deep Space Frontier)
*Dành cho những chặng đường thăng tiến cao nhất, bay ra ngoài quỹ đạo Trái Đất.
- **Cặp 1 (Tier 1 - Cơ bản):** Robot Bay Tròn Trợ Lý (A.I. Drone Companion) — Khoang đài quan sát bằng kính nhìn ra Trái Đất xanh ngắt giữa màn đêm vũ trụ (Observation Deck with Earth View).
- **Cặp 2 (Tier 2 - Khá):** Đại Bàng Tinh Vân (Mecha Star Eagle) bọc giáp mạ chrome bóng loáng — Cầu cảng tàu không gian vũ trụ tấp nập (Orbital Starport Docking Bay)
- **Cặp 3 (Tier 3 - Hiếm):** Sói Cơ Khí Quantum (Quantum Mech Wolf) với lõi hạt nhân năng lượng tím — Vành đai thiên thạch quay quanh Sao Thổ huyền ảo (Saturn Asteroid Belt Promenade).
- **Cặp 4 (Tier 4 - Siêu hiếm):** Rồng Cơ Khí Vũ Trụ (Cosmic Mecha Leviathan) sải cánh giữa không gian — Cánh cổng không-thời gian (Wormhole Portal) rực sáng giữa dải ngân hà đa sắc (Glowing Cosmic Nebula).

---

# ⚔️ HỆ THỐNG ĐẤU TRƯỜNG PVP ARENA NÂNG CẤP (ARENA 2.0 & RADAR ANALYTICS)

## 1. Giới hạn thi đấu Rank & Cơ chế nhân đôi phần thưởng theo Tier
Hệ thống thiết lập cơ chế cân bằng nền kinh tế ảo và kích thích người học nâng cấp gói hội viên:
- **Giới hạn số trận leo Rank hàng ngày:**
  - Gói `FREE`: Tối đa 10 trận Rank/ngày (theo dõi qua Redis `arena:daily_rank:{userId}:{YYYYMMDD}`, múi giờ UTC+7). Khi hết lượt, người chơi vẫn có thể đấu Giao Hữu hoặc vào chế độ Luyện từ vựng.
  - Gói `STARTER`, `PRO`, `ELITE`: Không giới hạn số trận leo Rank mỗi ngày.
- **Cơ chế x2 Coin và EXP mỗi ngày:**
  - Gói `FREE`: 0 trận x2/ngày (nhận thưởng tiêu chuẩn).
  - Gói `STARTER`: 3 trận x2/ngày.
  - Gói `PRO`: 5 trận x2/ngày.
  - Gói `ELITE`: 10 trận x2/ngày.
  - Phần thưởng x2 được tính tự động tại thời điểm kết thúc trận (`finalizeMatch`), cộng trực tiếp vào ví và hiển thị nhãn nhận diện trên màn hình kết quả ván đấu.

## 2. Chế độ Đấu Giao Hữu (Friendly Match)
- Cho phép người chơi thuộc mọi cấp gói (kể cả Free) tạo phòng riêng và mời bạn bè tranh tài trực tiếp qua Socket.IO.
- Trận đấu Giao Hữu không tính biến động RP (Rank Point) và LP (Leaderboard Point), bảo vệ thứ hạng người chơi khi thi đấu cọ xát.
- Vẫn tặng Coin và EXP thưởng bình thường (áp dụng x2 nếu còn lượt trong ngày) và lưu trữ dữ liệu câu hỏi vào `arena_match_words` phục vụ thống kê học thuật.

## 3. Cơ chế Gameplay 3 Lượt Thử (Three-Attempt Typo Tolerance)
- Khắc phục triệt để nhược điểm gõ lại vô hạn của hệ thống cũ để xác định chính xác câu trả lời sai:
  - **Sai lần 1 & lần 2:** Hệ thống kích hoạt hiệu ứng rung cảnh báo, hiển thị thông báo còn lượt thử, giữ nguyên chuỗi liên tiếp (Streak) để người học sửa lỗi chính tả/typo.
  - **Sai lần thứ 3:** Chính thức tính là câu SAI, ngắt chuỗi Streak, gửi mã lỗi lên máy chủ, ghi nhận vào lịch sử trận đấu và tự động chuyển sang câu hỏi tiếp theo.
  - Bổ sung thanh chỉ báo 3 chấm chuyển màu xanh sang đỏ trên nút điều khiển thi đấu.

## 4. Hồ Sơ Năng Lực 6 Chiều Radar (Pro Analytics)
Dành riêng cho hội viên gói `PRO` và `ELITE` tại Tab "Năng Lực" trong sảnh Arena:
- **Biểu đồ Radar Lục giác (6 Đỉnh Năng lực, thang điểm 0 - 100):**
  1. *Độ chính xác (Accuracy):* Tỷ lệ trả lời đúng trên tổng số câu đã làm thực tế qua 50 trận gần nhất.
  2. *Tốc độ phản xạ (Speed):* Đo lường thời gian trung bình hoàn thành mỗi câu hỏi (`p1_time_ms`). Ngưỡng <= 1200ms đạt 100 điểm, mỗi 100ms chậm hơn trừ 3 điểm.
  3. *Từ vựng cốt lõi (Core Vocab):* Tỷ lệ làm đúng các câu A1, A2, B1 (loại trừ idiom/collocation).
  4. *Từ vựng nâng cao (Advanced Vocab):* Tỷ lệ làm đúng các câu B2, C1, C2 (loại trừ idiom/collocation). Hiển thị "Chưa mở khóa" nếu người chơi chưa đạt rank có nhóm từ này.
  5. *Thành ngữ & Cụm từ (Idioms & Collocations):* Tỷ lệ làm đúng các câu thành ngữ và cụm kết hợp từ.
  6. *Tâm lý thi đấu (Match Composure):* Đánh giá 5 câu hỏi cuối cùng của các trận đấu căng thẳng. Chỉ tính cho các trận người chơi làm từ 20/25 câu trở lên.
- **Thống kê Học thuật Chuyên sâu:**
  - Bảng Top 3 chủ đề sở trường có tỷ lệ chiến thắng cao nhất và danh mục chủ đề cần cải thiện.
  - Biểu đồ phân bổ độ thuần thục theo khung tham chiếu chuẩn Châu Âu CEFR (A1 - C2).
  - Biểu đồ xu hướng phong độ và tỷ lệ chính xác qua 10 trận đấu gần nhất.
- **Thẻ Khóa VIP Mạ Vàng Hoàng Gia (Royal Gold Plated Paywall):**
  - Hiển thị trực quan cho tài khoản `FREE` và `STARTER` với khung viền mạ vàng kép, hào quang kim loại sang trọng, huy hiệu vương miện mạ vàng và nút CTA nổi khối kích thích nâng cấp.

---

# 🛍️ HỆ THỐNG VẬT PHẨM CỬA HÀNG, BOOSTERS, VOUCHER & STREAK 48H

Quản lý đồng bộ bởi [economy-repository.ts](../backend/modules/economy/economy-repository.ts), [voucher-service.ts](../backend/modules/economy/voucher-service.ts), [streak.ts](../backend/utils/streak.ts), [itemTypeMeta.ts](../frontend/src/app/utils/itemTypeMeta.ts), [ItemVisual.tsx](../frontend/src/app/components/shared/ItemVisual.tsx) và [streakHelper.ts](../frontend/src/app/utils/streakHelper.ts).

## 1. Phân loại 11 loại Vật phẩm (`items.type` ENUM)

| Nhóm | Giá trị `type` | Tiền tệ | Cơ chế sử dụng & Tác động |
| :--- | :--- | :--- | :--- |
| **Trang trí vĩnh viễn** | `AVATAR` | Coin / Diamond | Ảnh đại diện tỉ lệ `1:1`; chỉ mua 1 lần, trang bị qua `POST /api/store/equip/:itemId` (`users.avatar_url`). |
| | `COVER_PHOTO` | Coin / Diamond | Ảnh bìa tỉ lệ `16:9`; chỉ mua 1 lần, trang bị lên Profile (`users.cover_url`). |
| **Bảo vệ Chuỗi (Hiếm)** | `STREAK_FREEZE` | Diamond (nhiều) | Chủ động **Bật / Tắt (`is_active`)** trong Kho đồ. Khi nghỉ học (`diffDays > 1`) và `is_active = TRUE`: đủ bình -> trừ đúng `daysMissed` bình và giữ mạch chuỗi; không đủ -> trừ sạch số bình đang bật để đỡ những ngày đầu trước khi chuỗi chính thức đứt về `1`. |
| | `STREAK_RESTORE` | Diamond (nhiều) | Kích hoạt một lần trong **cửa sổ 48 giờ** kể từ `00:00 (UTC+7)` của ngày đầu tiên bị lỡ không có Freeze/ELITE che chắn (`wallets.streak_broken_at`). Nối lại chuỗi cũ ngay cả khi user chưa học (`previous + 1`) hoặc đã học chuỗi mới `1`/`2` trong 48h (`previous_streak + current_streak`). |
| **Booster Đấu trường** | `EXP_BOOSTER` | Coin | Chủ động Bật / Tắt trong Kho đồ; áp dụng cho **1 trận Arena** (`RANK` hoặc `NORMAL`, không dùng cho `FRIENDLY`) -> nhân đôi EXP nhận được rồi tự tiêu hao `1` bình. |
| | `COIN_BOOSTER` | Coin | Chủ động Bật / Tắt trong Kho đồ; áp dụng cho **1 trận Arena** (`RANK` hoặc `NORMAL`, không dùng cho `FRIENDLY`) -> nhân đôi LexiCoin thưởng rồi tự tiêu hao `1` bình. |
| | `RANK_BOOST` | Coin | Chủ động Bật / Tắt; áp dụng cho **1 trận Rank** -> nếu thắng sẽ **nhân đôi cả RP lẫn LP** (`RP x2`, `LP x2`), tự tiêu hao sau trận. |
| | `RANK_SHIELD` | Coin | Chủ động Bật / Tắt; áp dụng cho **1 trận Rank** -> nếu thua sẽ chặn mất điểm RP/LP và giữ nguyên bậc Rank, tự tiêu hao sau trận. |
| **Rương ngẫu nhiên** | `MYSTERY_BOX` | Coin | Giới hạn mở **1 lần/ngày (`UTC+7`)** (kiểm tra kép bằng Redis `store:mystery_box:daily:{userId}:{YYYYMMDD}` và `billing_transactions`). Rơi ngẫu nhiên 1 Booster hoặc Voucher (loại trừ chính `MYSTERY_BOX`). |
| **Voucher Cửa Hàng** | `SHOP_VOUCHER` | Coin / Diamond | Giảm `%` (`discount_percent`, `1–95%`) khi mua `AVATAR`, `COVER_PHOTO` hoặc Boosters trong Store (không áp dụng cho `MYSTERY_BOX` hoặc Voucher khác; giá tối thiểu `1`). Lưu riêng trong `user_vouchers` với hạn dùng (`duration_days`, mặc định `14` ngày). |
| **Voucher Thanh Toán** | `PAYMENT_VOUCHER` | Diamond | Giảm `%` giá trị đơn VNĐ thật khi mua/gia hạn/nâng cấp gói `SUBSCRIPTION` hoặc gói `COIN_PACK`/`DIAMOND_PACK` (chặn áp dụng cho Nạp tiền Ví `pkg_wallet_topup` và gói Trial 0đ; tối thiểu `2.000 VNĐ`). Tự động quét và áp mã tốt nhất khi Auto-Renew. |

### Cơ chế Hạn sử dụng, Nguồn nhận & Trải nghiệm Kho đồ Voucher
- **3 nguồn sở hữu:** (1) Mua trực tiếp trong **Reward Store** bằng Coin/Diamond (Admin tạo/chỉnh giá, `%` giảm, `duration_days` tại `AdminEconomyView`); (2) Nhận từ **Chiến dịch Quà tặng Sự kiện** (`reward_campaigns` gắn `item_id` Voucher qua modal thông báo hình chuông); (3) Mở **Mystery Box** hàng ngày.
- **Vòng đời `user_vouchers`:** Mỗi Voucher cấp ra được gán thời hạn riêng (`expires_at = NOW() + duration_days`). Các voucher quá hạn được tự động chuyển sang `EXPIRED` khi tải cửa hàng/kho đồ/thanh toán và qua cronjob lúc `00:00 ICT` (`expireStaleUserVouchers`).
- **Thẻ đồng nhất & Fallback ảnh (`ItemVisual.tsx`):** Mọi ảnh vật phẩm dùng chung `ItemThumbnail` (tự rơi về icon Lucide chuẩn của loại vật phẩm tương tự `Streak Freeze` nếu URL trống hoặc ảnh lỗi) và pill phân loại `ItemTypeBadge`. Card trên Store và My Items cố định chiều cao đồng bộ hàng, phần mô tả chi tiết được hiển thị qua `Tooltip` khi hover và trong Confirm Purchase Modal.

### Tỉ lệ rơi Rương Bí Ẩn (`pickMysteryRewardCandidate`)
Trọng số được chuẩn hóa trên các vật phẩm hợp lệ đang `is_active = TRUE` trong DB; riêng nhóm Voucher còn chia thêm trọng số nội bộ theo `1 / Math.max(10, discount_percent)` nên Voucher giảm `%` càng sâu thì tỉ lệ rơi càng hiếm:
- **Ngày thường (Thứ 2 – Thứ 6):** `EXP_BOOSTER` (`18.5`), `COIN_BOOSTER` (`18.5`), `RANK_BOOST` (`18.5`), `RANK_SHIELD` (`18.5`), `SHOP_VOUCHER` (`15`), `PAYMENT_VOUCHER` (`5`), `STREAK_FREEZE` (`3`), `STREAK_RESTORE` (`3`).
- **Cuối tuần (Thứ 7 – Chủ Nhật theo `UTC+7`):** Tăng mạnh tỉ lệ vật phẩm hiếm và Voucher thanh toán: `STREAK_FREEZE` (`10`), `STREAK_RESTORE` (`10`), `PAYMENT_VOUCHER` (`7`), `SHOP_VOUCHER` (`15`), còn lại `EXP_BOOSTER` (`14.5`), `COIN_BOOSTER` (`14.5`), `RANK_BOOST` (`14.5`), `RANK_SHIELD` (`14.5`).

## 2. Cơ chế Chuỗi 48h & Trạng thái Ngọn lửa UI
- Hàm `getStreakStatus(userId)` tính toán thuần 5 trạng thái ngọn lửa (`flameState`): `LIT` (hôm nay đã học — cam rực), `UNLIT` (hôm nay chưa học — xám nhạt), `FROZEN` (được `STREAK_FREEZE` che chắn — xanh băng), `PROTECTED` (đặc quyền gói `ELITE` — vàng kim), `BROKEN` (đã đứt, chưa học lại — xám tắt).
- Trong suốt **48 giờ** (`STREAK_RESTORE_WINDOW_MS`), ngay cả khi user đã học lại làm chuỗi thực tế về `1`:
  - **Header ([App.tsx](../frontend/src/app/App.tsx)):** Hiển thị chip **`Khôi phục {N}d · {thời gian}`** cạnh pill Streak; bấm vào mở Popover đếm ngược và cho phép khôi phục trực tiếp hoặc mở nhanh Kho Boosters.
  - **Hồ sơ ([ProfileView.tsx](../frontend/src/app/components/dashboard/ProfileView.tsx)):** Hiển thị sắc lửa tương ứng trên card "Chuỗi học" và **Banner khôi phục 48h** có nút CTA thực thi tại chỗ.
  - **Kho đồ ([StoreView.tsx](../frontend/src/app/components/dashboard/StoreView.tsx)):** Vô hiệu hóa nút dùng `STREAK_RESTORE` nếu chuỗi chưa đứt/đã quá 48h hoặc đang được ELITE/Freeze bảo vệ (`STREAK_STILL_PROTECTED`).

