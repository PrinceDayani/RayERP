'use client';

import { useState, useEffect } from 'react';
import { chatAPI } from '@/lib/api/chatAPI';
import ChatSidebar from './ChatSidebar';
import ChatWindow from './ChatWindow';
import { useSocket } from '@/hooks/useSocket';
import { MessageCircle, Shield } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';

interface Chat {
  _id: string;
  participants: Array<{ _id: string; name: string; email: string }>;
  lastMessage?: string;
  lastMessageTime?: string;
  isGroup: boolean;
  groupName?: string;
  messages: any[];
}

export default function ChatInterface() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [loading, setLoading] = useState(true);
  const [forwarding, setForwarding] = useState<any | null>(null);
  const socket = useSocket();
  const { user } = useAuth();
  const isRoot = (user as any)?.role?.name?.toLowerCase() === 'root';

  useEffect(() => {
    loadChats();
  }, []);

  useEffect(() => {
    if (!socket) return;

    socket.on('chat:message', (data: any) => {
      if (selectedChat?._id === data.chatId) {
        setSelectedChat((prev) => {
          if (!prev) return prev;
          // The sender already has this message from the send response
          if (data.message?._id && prev.messages?.some((m) => m._id === data.message._id)) {
            return prev;
          }
          // Ensure message has proper structure before adding
          if (data.message && data.message.sender) {
            const newMessage = {
              ...data.message,
              status: 'delivered' // Mark as delivered when received
            };
            return {
              ...prev,
              messages: [...(prev.messages || []), newMessage]
            };
          }
          return prev;
        });
      }
      loadChats();
    });

    socket.on('message_status_update', (data: any) => {
      if (selectedChat?._id === data.chatId) {
        setSelectedChat((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.map(msg => 
              msg._id === data.messageId 
                ? { ...msg, status: data.status }
                : msg
            )
          };
        });
      }
    });

    socket.on('messages_read', (data: any) => {
      if (selectedChat?._id === data.chatId) {
        setSelectedChat((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            messages: prev.messages.map(msg => 
              data.messageIds.includes(msg._id)
                ? { ...msg, status: 'read', read: true }
                : msg
            )
          };
        });
      }
    });

    socket.on('chat:message_deleted', (data: any) => {
      if (selectedChat?._id === data.chatId) {
        setSelectedChat((prev) => prev
          ? { ...prev, messages: prev.messages.filter((m) => m._id !== data.messageId) }
          : prev);
      }
      loadChats();
    });

    return () => {
      socket.off('chat:message');
      socket.off('chat:message_deleted');
      socket.off('message_status_update');
      socket.off('messages_read');
    };
  }, [socket, selectedChat]);

  const loadChats = async () => {
    try {
      const response = await chatAPI.getChats();
      setChats(response.data || []);
    } catch (error) {
      console.error('Failed to load chats:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectChat = async (chat: Chat) => {
    setSelectedChat({ ...chat, messages: [] }); // Initialize with empty messages
    try {
      const response = await chatAPI.getMessages(chat._id);
      setSelectedChat({ ...chat, messages: response.data || [] });
      
      // Try to mark messages as read, but don't fail if it doesn't work
      try {
        await chatAPI.markAsRead(chat._id);
      } catch (markReadError) {
        console.warn('Failed to mark messages as read:', markReadError);
        // Continue execution even if markAsRead fails
      }
      
      if (socket) {
        socket.emit('join_chat', chat._id);
      }
    } catch (error) {
      console.error('Failed to load messages:', error);
      setSelectedChat({ ...chat, messages: [] }); // Fallback to empty messages on error
    }
  };

  const handleSendMessage = async (content: string, type?: string, fileData?: string, fileName?: string, fileSize?: number, mimeType?: string) => {
    if (!selectedChat) return;
    try {
      const response = await chatAPI.sendMessage(selectedChat._id, content, type, fileData, fileName, fileSize, mimeType);
      if (response.data) {
        setSelectedChat(response.data);
      }
      loadChats();
    } catch (error: any) {
      toast({
        title: 'Message not sent',
        description: error?.response?.data?.message || 'Please try again.',
        variant: 'destructive'
      });
    }
  };

  const handleDeleteMessage = async (message: any) => {
    if (!selectedChat) return;
    try {
      await chatAPI.deleteMessage(selectedChat._id, message._id);
      setSelectedChat((prev) => prev
        ? { ...prev, messages: prev.messages.filter((m) => m._id !== message._id) }
        : prev);
      loadChats();
    } catch (error: any) {
      toast({
        title: 'Could not delete message',
        description: error?.response?.data?.message || 'Please try again.',
        variant: 'destructive'
      });
    }
  };

  const handleForwardTo = async (target: Chat) => {
    if (!selectedChat || !forwarding) return;
    try {
      const response = await chatAPI.forwardMessage(selectedChat._id, forwarding._id, target._id);
      if (target._id === selectedChat._id && response.data) {
        setSelectedChat(response.data);
      }
      setForwarding(null);
      toast({ title: 'Message forwarded' });
      loadChats();
    } catch (error: any) {
      toast({
        title: 'Could not forward message',
        description: error?.response?.data?.message || 'Please try again.',
        variant: 'destructive'
      });
    }
  };

  const chatLabel = (chat: Chat) => {
    if (chat.isGroup) return chat.groupName || 'Group Chat';
    const others = chat.participants.filter((p) => p._id !== user?._id);
    return others.map((p) => p.name).join(', ') || 'Unknown User';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="flex h-full relative">
      {isRoot && (
        <div className="absolute top-0 left-0 right-0 z-10 bg-red-600 text-white px-4 py-2 flex items-center justify-center gap-2 shadow-lg">
          <Shield className="w-4 h-4" />
        </div>
      )}
      <div className={`flex h-full w-full ${isRoot ? 'pt-10' : ''}`}>
        <ChatSidebar
          chats={chats}
          selectedChat={selectedChat}
          onSelectChat={handleSelectChat as any}
          onRefresh={loadChats}
        />
        {selectedChat ? (
          <ChatWindow
            chat={selectedChat}
            onSendMessage={handleSendMessage}
            onDeleteMessage={handleDeleteMessage}
            onForwardMessage={setForwarding}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-900">
            <div className="text-center">
              <MessageCircle className="w-20 h-20 mx-auto text-gray-300 dark:text-gray-700 mb-4" />
              <h3 className="text-xl font-semibold text-gray-600 dark:text-gray-400 mb-2">
                {isRoot ? 'Select a conversation to monitor' : 'Select a conversation'}
              </h3>
              <p className="text-gray-500 dark:text-gray-500">
                {isRoot ? 'View any conversation in the system' : 'Choose a chat from the sidebar to start messaging'}
              </p>
            </div>
          </div>
        )}
      </div>
      <Dialog open={!!forwarding} onOpenChange={(open) => !open && setForwarding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Forward message</DialogTitle>
            <DialogDescription>Choose a conversation to forward this message to.</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto space-y-1">
            {chats.length === 0 ? (
              <p className="text-sm text-muted-foreground">No conversations available.</p>
            ) : (
              chats.map((chat) => (
                <Button
                  key={chat._id}
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => handleForwardTo(chat)}
                >
                  {chatLabel(chat)}
                </Button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
