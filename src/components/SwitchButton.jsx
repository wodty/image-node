import React, { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';

const updateRating  = async (initName, rating) => {
  try {
    const res = await fetch(`/api/admin/block`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        "name": initName,
        "rating": rating
      }),
    });
    const res_data = await res.json();
    if (res_data.success) {
      toast.success(rating === 3
        ? '已屏蔽：不进展示墙、直链返回拦截图，图片和记录都还在'
        : '已恢复：重新上墙，直链可正常访问');
    } else {
      toast.error('操作失败!');
    }
  } catch (error) {
    toast.error(error.message);
  }
};

const Switcher = ({ initialChecked, initName, onChanged }) => {
  // D1 里的 rating 可能是字符串（"3.0"），统一转数字再判断
  const isBlocked = Number(initialChecked) === 3;
  const [isChecked, setIsChecked] = useState(isBlocked);
  // const isDisabled = initialChecked > 3;
  // console.log(initName);
  const isDisabled = initName.startsWith('/file') || initName.startsWith('/cfile') || initName.startsWith('/rfile');

  useEffect(() => {
    setIsChecked(Number(initialChecked) === 3);
  }, [initialChecked]);

  const handleCheckboxChange = async () => {
    // console.log(isDisabled);
    if (!isDisabled) return;

    const newRating = isChecked ? 1 : 3;
    await updateRating(initName, newRating);
    setIsChecked(!isChecked);
    if (onChanged) onChanged();
  };




  return (
    <label className="autoSaverSwitch relative inline-flex cursor-pointer select-none items-center" title={isChecked ? '已屏蔽：不进展示墙，直链返回拦截图（记录还在，点一下恢复）' : '上墙中：点击则屏蔽（不会删除图片）'}>
      <input
        type="checkbox"
        name="autoSaver"
        className="sr-only"
        checked={isChecked}
        onChange={handleCheckboxChange}
        disabled={!isDisabled}
      />
      <span
        className={`slider mr-2 flex h-[24px] w-[46px] items-center rounded-full p-1 transition duration-200 ${isChecked ? 'bg-rose-500/80' : 'bg-slate-600/70'}`}
      >
        <span
          className={`dot h-[16px] w-[16px] rounded-full bg-white/90 duration-200 ${isChecked ? 'translate-x-[22px]' : ''}`}
        ></span>
      </span>
      <span className={`w-8 text-[10px] ${isChecked ? 'text-rose-500' : 't-faint'}`}>
        {isChecked ? '屏蔽' : '上墙'}
      </span>
    </label>
  );
};

export default Switcher;
