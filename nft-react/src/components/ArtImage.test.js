import { render, screen, fireEvent } from '@testing-library/react';
import ArtImage from './ArtImage';

// jsdom 不会真正加载图片，onLoad/onError 不会自己触发，所以要手动 fireEvent。
describe('ArtImage 加载态', () => {
  test('初始显示「图片加载中」指示器', () => {
    render(<ArtImage src="https://example.com/x.png" alt="测试" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  test('加载完成后撤掉指示器', () => {
    render(<ArtImage src="https://example.com/x.png" alt="测试" />);
    fireEvent.load(screen.getByRole('img'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('加载失败也撤掉指示器，避免一直转圈', () => {
    render(<ArtImage src="https://example.com/x.png" alt="测试" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('small 缩略图给指示器加 art-loader--sm', () => {
    render(<ArtImage small src="https://example.com/x.png" alt="测试" />);
    expect(screen.getByRole('status')).toHaveClass('art-loader--sm');
  });
});
