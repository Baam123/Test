/* Danh sách trò chơi.
   Mỗi trò là một thư mục trong js/games/<tên>/ và tự đăng ký ở đây bằng registerGame({...}).
   Phần lõi (js/core) chỉ nói chuyện với trò qua "khuôn" bên dưới, không biết trò cụ thể nào.

   Khuôn của một trò (dấu ? = không bắt buộc):
     id            'loto'               mã trò, cũng là data-act của nút CHƠI ở trang chính
     title         'LÔ TÔ'              tiêu đề màn hình tạo/vào phòng
     name          'Lô tô'              tên dùng trong lời mời
     icon, cardTitle, blurb             thẻ trò ở trang chính
     createHint                         dòng giải thích ở khung "Tạo phòng mới"
     maxPlayers                         số người tối đa
     joinMidGame                        true = cho người mới vào khi ván đang chơi
     kickMidGame                        true = chủ phòng được mời người ra khi ván đang chơi
     panel         '#rGame'             khung chứa bàn chơi (ẩn khi chưa vào ván)
     quietActs?    ['kinh']             các nút không kèm tiếng "tách" mặc định
     hostStart()                        chủ phòng bấm bắt đầu / ván mới
     renderLobby(st, host)              phòng chờ
     renderGame(st)                     bàn chơi
     renderOver(el, host)               bảng kết quả khi hết ván
     renderBar(bar)                     thanh nút dưới đáy khi đang chơi
     actions?      { tên: (nút) => … }  xử lý các nút data-act của trò
     onTap?(e)     => boolean           chạm vào bàn chơi (lá bài, ô số…), true nếu đã xử lý
     hostMessage?(cid, m) => boolean    chủ phòng nhận tin từ người chơi
     guestMessage?(m)     => boolean    người chơi nhận tin riêng từ chủ phòng
     onPlayerJoined?(cid)               có người vào (hoặc vào lại) phòng
     onState?(st)                       mỗi khi trạng thái ván đổi: âm thanh, rung, dữ liệu phụ
     onResume?()                        chủ phòng mở lại phòng cũ
     bots?         true                 trò có thể chơi với máy (hiện nút "Chơi với máy")
     botTurn?(st)  => cid | null        máy nào đang tới lượt (null nếu không phải máy)
     botAct?(cid)                       cho máy đó đánh một nước (dùng đúng hàm của người chơi thật)
     botDelay?(st) => ms                chờ thêm bao lâu trước khi máy đi (vd. cho hoạt ảnh chạy xong)
     soloBots?     1                    số máy tự thêm khi bấm "Chơi với máy" (mặc định 3, tối đa maxPlayers - 1)
     resetLocal?()                      xoá dữ liệu riêng của trò khi rời/tạo phiên mới
*/
export const GAMES = {};
export function registerGame(def) { GAMES[def.id] = def; return def; }
export function gameOf(st) { return (st && GAMES[st.game]) || Object.values(GAMES)[0]; }
