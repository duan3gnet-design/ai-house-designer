import type { FloorPlan } from '../shared/types';

const ROOM_LABELS: Record<string, string> = {
  living_room: 'Phòng khách',
  kitchen: 'Bếp',
  bedroom: 'Phòng ngủ',
  bathroom: 'WC',
  dining_room: 'Phòng ăn',
  garage: 'Gara',
  balcony: 'Ban công',
  stairs: 'Cầu thang',
  hallway: 'Hành lang',
  yard: 'Sân',
  worship_room: 'Phòng thờ',
  storage: 'Kho',
  other: 'Khác',
};

export default function RoomList({ plan }: { plan: FloorPlan }) {
  const floors = Array.from(new Set(plan.rooms.map((r) => r.floor))).sort((a, b) => a - b);

  return (
    <div className="room-list">
      <h3>{plan.title}</h3>

      {floors.map((floor) => (
        <div key={floor} className="room-list-floor">
          <h4>Tầng {floor}</h4>
          <table>
            <thead>
              <tr>
                <th>Tên phòng</th>
                <th>Loại</th>
                <th>Diện tích</th>
              </tr>
            </thead>
            <tbody>
              {plan.rooms
                .filter((r) => r.floor === floor)
                .map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{ROOM_LABELS[r.type] ?? r.type}</td>
                    <td>{(r.width * r.height).toFixed(1)} m²</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ))}

      <p className="total-area">
        Tổng diện tích sàn xây dựng: <strong>{plan.totalBuildAreaM2} m²</strong>
      </p>

      {plan.designNotes && <p className="design-notes">💡 {plan.designNotes}</p>}
    </div>
  );
}
