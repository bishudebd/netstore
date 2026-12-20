import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export interface RevenueDatum {
  day: string;
  revenue: number;
  orders: number;
}

interface AdminChartsProps {
  data: RevenueDatum[];
  isDemo: boolean;
}

const AdminCharts: React.FC<AdminChartsProps> = ({ data, isDemo }) => (
  <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
    <div className="border border-[#0B132B]/10 bg-white p-4 sm:p-6 lg:col-span-8 dark:border-white/10 dark:bg-[#0E1833]">
      <h2 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
        7-Day Revenue Overview {isDemo ? '(Sample Data)' : ''}
      </h2>
      <div className="mt-4 h-56 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
            <XAxis dataKey="day" tick={{ fontSize: 12 }} stroke="#64748B" />
            <YAxis tick={{ fontSize: 12 }} stroke="#64748B" />
            <Tooltip formatter={(value) => [`₹${value}`, 'Revenue']} />
            <Area
              type="monotone"
              dataKey="revenue"
              stroke="#D4AF37"
              strokeWidth={2}
              fill="#0B132B"
              fillOpacity={0.14}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>

    <div className="border border-[#0B132B]/10 bg-white p-4 sm:p-6 lg:col-span-4 dark:border-white/10 dark:bg-[#0E1833]">
      <h2 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
        Daily Order Volume
      </h2>
      <div className="mt-4 h-56 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
            <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#64748B" />
            <YAxis tick={{ fontSize: 11 }} stroke="#64748B" allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="orders" fill="#0B132B" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  </div>
);

export default AdminCharts;
