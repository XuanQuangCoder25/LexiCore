import React, { useState } from 'react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../components/ui/popover';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import {
  MessageSquare,
  UserPlus,
  Check,
  Clock,
  GraduationCap,
  Shield,
  Loader2,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import { CommunityAuthor } from '../../services/community-service';
import { getInitials } from '../social/utils';
import { getNameGradientClass, getVipAvatarFrameClass } from '../../utils/vipStyling';

interface AuthorPopoverProps {
  author: CommunityAuthor;
  authorRole?: string;
  children: React.ReactNode;
}

export const AuthorPopover: React.FC<AuthorPopoverProps> = ({
  author,
  authorRole,
  children,
}) => {
  const social = useSocial();
  const [addingFriend, setAddingFriend] = useState(false);

  const currentUserId = social?.currentUserId;
  const isSelf = currentUserId === author.id;
  const isOnline = social?.onlineUserIds?.has(author.id);

  // Quan hệ bạn bè
  const isFriend = social?.friends?.some((f) => f.id === author.id);
  const isSent = social?.sentRequests?.some((r) => r.user.id === author.id);
  const receivedReq = social?.receivedRequests?.find((r) => r.user.id === author.id);

  const handleOpenChat = () => {
    if (social?.openChatWithFriend) {
      social.openChatWithFriend({
        id: author.id,
        full_name: author.full_name,
        avatar_url: author.avatar_url,
      });
    }
  };

  const handleAddFriend = async () => {
    if (!social?.sendFriendRequest) return;
    try {
      setAddingFriend(true);
      await social.sendFriendRequest(author.id);
    } finally {
      setAddingFriend(false);
    }
  };

  const handleAcceptFriend = async () => {
    if (!social?.acceptRequest || !receivedReq) return;
    try {
      setAddingFriend(true);
      await social.acceptRequest(receivedReq.request_id);
    } finally {
      setAddingFriend(false);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-72 p-4 text-xs space-y-3" align="start">
        {/* Profile Header */}
        <div className="flex items-center gap-3">
          <div className="relative">
            <Avatar className={`h-12 w-12 border-2 border-border ${getVipAvatarFrameClass(author.tier)}`}>
              <AvatarImage src={author.avatar_url || ''} />
              <AvatarFallback className="bg-primary/10 text-primary font-bold text-sm">
                {getInitials(author.full_name)}
              </AvatarFallback>
            </Avatar>
            {/* Online Indicator */}
            <span
              className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-background ${
                isOnline ? 'bg-emerald-500' : 'bg-muted-foreground/40'
              }`}
              title={isOnline ? 'Đang online' : 'Ngoại tuyến'}
            />
          </div>

          <div className="min-w-0 flex-1">
            <h4 className={`font-bold text-sm truncate ${getNameGradientClass(author.tier) || 'text-foreground'}`}>{author.full_name}</h4>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                Cấp độ {author.level}
              </Badge>
              {isOnline && (
                <span className="text-[10px] text-zinc-700 dark:text-zinc-300 font-medium inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  <span>Đang hoạt động</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Roles & Info */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {authorRole === 'CONTENT_CREATOR' && (
            <Badge className="text-[10px] py-0 h-4 bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 inline-flex items-center gap-1 font-medium">
              <GraduationCap className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              <span>Giảng viên / Creator</span>
            </Badge>
          )}
          {authorRole === 'ADMIN' && (
            <Badge className="text-[10px] py-0 h-4 bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 inline-flex items-center gap-1 font-medium">
              <Shield className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              <span>Quản trị viên</span>
            </Badge>
          )}
        </div>

        {/* Action Buttons */}
        {!isSelf && (
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/50">
            {/* Nút Nhắn tin 1-1 */}
            <Button
              variant="default"
              size="sm"
              className="h-7 text-xs inline-flex items-center gap-1.5 font-medium"
              onClick={handleOpenChat}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              <span>Nhắn tin</span>
            </Button>

            {/* Nút Kết bạn */}
            {isFriend ? (
              <Button variant="secondary" size="sm" className="h-7 text-xs inline-flex items-center gap-1 font-medium text-zinc-900 dark:text-zinc-100" disabled>
                <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>Bạn bè</span>
              </Button>
            ) : isSent ? (
              <Button variant="outline" size="sm" className="h-7 text-xs inline-flex items-center gap-1 font-medium text-muted-foreground" disabled>
                <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>Đã gửi</span>
              </Button>
            ) : receivedReq ? (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs inline-flex items-center gap-1 font-medium text-zinc-900 dark:text-zinc-100 border-zinc-400"
                onClick={handleAcceptFriend}
                disabled={addingFriend}
              >
                {addingFriend ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" strokeWidth={2} />
                ) : (
                  <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                )}
                <span>Đồng ý</span>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs inline-flex items-center gap-1.5 font-medium"
                onClick={handleAddFriend}
                disabled={addingFriend}
              >
                {addingFriend ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" strokeWidth={2} />
                ) : (
                  <UserPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                )}
                <span>Kết bạn</span>
              </Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};
